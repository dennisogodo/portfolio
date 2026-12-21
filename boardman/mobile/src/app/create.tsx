import type { GameId } from '@boardman/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { send } from '@/lib/api';
import { useApp } from '@/lib/live';
import { C, coins } from '@/theme';
import { Button, Card, Choice, Coins, Field, Loading, Row, Screen, T, Toggle } from '@/ui';

export default function Create() {
  const p = useLocalSearchParams<{ game?: GameId; stake?: string; invite?: string }>();
  const { games, me, refresh, toast } = useApp();
  const [game, setGame] = useState<GameId>(p.game ?? 'chess');
  const [seats, setSeats] = useState(2);
  const [open, setOpen] = useState<'public' | 'private'>(p.invite ? 'private' : 'public');
  const [staked, setStaked] = useState(p.stake === '1');
  const [stake, setStake] = useState('');
  const [watch, setWatch] = useState(true);
  const g = games.find((x) => x.id === game);
  useEffect(() => { if (g && seats > g.maxPlayers) setSeats(g.maxPlayers); }, [g, seats]);
  if (!g || !me) return <Screen title="Create a room" back><Loading /></Screen>;
  const min = Math.max(g.minStake, me.minStake), max = Math.min(g.maxStake, me.maxStake);
  const allowed = staked && !me.stakingBlock;
  const n = allowed ? parseInt(stake, 10) || 0 : 0;
  const pool = n * seats, fee = Math.floor((pool * me.commissionBps) / 10000);
  const problem = !allowed ? null : !stake ? null : n < min || n > max ? `Between ${coins(min)} and ${coins(max)}` : n > me.available ? `You have ${coins(me.available)} available` : null;
  const go = async () => {
    try {
      const r = await send('/rooms', { game, visibility: open, seats, stake: n, allowSpectators: watch });
      if (p.invite) await send(`/rooms/${r.id}/invite`, { userId: p.invite }).catch((e) => toast(e.message));
      void refresh();
      router.replace(`/room/${r.id}`);
    } catch (e) { toast((e as Error).message); }
  };
  return (
    <Screen title={staked ? 'Create a challenge' : 'Create a room'} back>
      <Choice scroll value={game} onChange={setGame} options={games.map((x) => ({ value: x.id, label: x.name }))} />
      {g.maxPlayers > g.minPlayers && <View style={{ gap: 8 }}><T bold>Players</T><Choice value={seats} onChange={setSeats} options={Array.from({ length: g.maxPlayers - g.minPlayers + 1 }, (_, i) => ({ value: g.minPlayers + i, label: String(g.minPlayers + i) }))} /></View>}
      <View style={{ gap: 8 }}><T bold>Who can join</T><Choice value={open} onChange={setOpen} options={[{ value: 'public', label: 'Anyone' }, { value: 'private', label: 'Invited only' }]} /></View>
      <Card>
        <Toggle label="Play for Boardcoins" hint="Every player puts in the same stake" value={staked} onChange={setStaked} />
        {staked && me.stakingBlock && <><T color={C.gold}>{me.stakingBlock}.</T>{!me.verified ? <Button small title="Verify email" onPress={() => router.push('/verify')} /> : me.stakingBlock.includes('identity') && <Button small title="Verification settings" onPress={() => router.push('/settings')} />}<T muted size={14}>You can still create this as a free room.</T></>}
        {allowed && <>
          <Field label="Your stake" keyboardType="number-pad" value={stake} onChangeText={(v) => setStake(v.replace(/\D/g, ''))} placeholder={String(min)} error={problem} hint={`${coins(min)} to ${coins(max)}. You have ${coins(me.available)}`} />
          <Row gap={8}>{[min, min * 5, min * 10, min * 20].filter((x) => x <= max).map((x) => <Button key={x} small kind="quiet" style={{ flex: 1 }} title={coins(x)} onPress={() => setStake(String(x))} />)}</Row>
          {n > 0 && !problem && <View style={{ gap: 6, paddingTop: 6 }}>
            <Row style={{ justifyContent: 'space-between' }}><T muted>Prize pool</T><Coins n={pool} color={C.text} /></Row>
            <Row style={{ justifyContent: 'space-between' }}><T muted>Boardman commission, {me.commissionBps / 100}%</T><Coins n={fee} color={C.text} /></Row>
            <Row style={{ justifyContent: 'space-between' }}><T bold>Winner receives</T><Coins n={pool - fee} size={18} /></Row>
            <T muted size={13}>Your stake is reserved now and returned if nobody joins, the room closes or the game is drawn. Leaving a game for good forfeits it.</T>
          </View>}
        </>}
      </Card>
      <Toggle label="Allow spectators" hint="Viewers never see hidden cards or tiles" value={watch} onChange={setWatch} />
      <Button title={n ? `Reserve ${coins(n)} and create` : 'Create room'} disabled={allowed && (!n || !!problem)} onPress={go} />
    </Screen>
  );
}
