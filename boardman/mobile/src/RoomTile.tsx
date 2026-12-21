import { router } from 'expo-router';
import { View } from 'react-native';
import { GameArt } from './GameArt';
import type { RoomCard } from './lib/types';
import { C } from './theme';
import { Button, Card, Coins, Icon, Row, T } from './ui';

export const Slots = ({ filled, seats }: { filled: number; seats: number }) => (
  <Row gap={4} style={{ minHeight: 14 }}>{Array.from({ length: seats }, (_, i) => <View key={i} style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: i < filled ? C.gold : 'transparent', borderWidth: 1.5, borderColor: i < filled ? C.gold : C.muted }} />)}</Row>
);
export function RoomTile({ r, onDecline }: { r: RoomCard; onDecline?: () => unknown }) {
  const live = r.status === 'active';
  const open = () => router.push(`/room/${r.id}`);
  return (
    <Card onPress={open} label={`${r.gameName} hosted by ${r.host}${r.stake ? `, stake ${r.stake}` : ', free'}`}>
      <Row gap={12}>
        <View style={{ borderRadius: 10, overflow: 'hidden' }}><GameArt game={r.game} size={58} /></View>
        <View style={{ flex: 1, gap: 3 }}>
          <T bold size={16} lines={1}>{r.gameName}</T>
          <T muted size={13} lines={1}>{r.from ? `${r.from} invited you` : live ? r.players.join(' v ') : `Hosted by ${r.host}`}</T>
          <Row gap={8}>{live ? <><Icon name="eye" size={15} color={C.muted} /><T size={13} muted>{r.watching} watching</T></> : <><Slots filled={r.filled} seats={r.seats} /><T size={13} muted>{r.seats - r.filled} open</T></>}</Row>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 6 }}>
          {r.stake > 0 ? <><Coins n={r.stake} /><T size={12} muted>Win {r.prize.toLocaleString('en-US')}</T></> : <T size={14} bold color={C.success}>Free</T>}
          <Button small kind={live ? 'quiet' : 'gold'} title={live ? 'Watch' : 'View'} onPress={open} />
        </View>
      </Row>
      {onDecline && <Button small kind="quiet" title="Decline" onPress={onDecline} />}
    </Card>
  );
}
