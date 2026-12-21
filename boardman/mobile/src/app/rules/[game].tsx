import type { GameId } from '@boardman/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { GameArt } from '@/GameArt';
import { useApp } from '@/lib/live';
import { Button, H, Loading, Row, Screen, T } from '@/ui';

export default function Rules() {
  const { game } = useLocalSearchParams<{ game: GameId }>();
  const { games, signedIn } = useApp();
  const g = games.find((x) => x.id === game);
  if (!g) return <Screen title="Rules" back><Loading /></Screen>;
  const time = g.matchSeconds ? `${g.matchSeconds / 60} minutes each` : `${g.turnSeconds} seconds a turn`;
  return (
    <Screen title={g.name} back>
      <Row gap={16}><View style={{ borderRadius: 16, overflow: 'hidden' }}><GameArt game={game} size={104} /></View><View style={{ flex: 1, gap: 4 }}><T size={16}>{g.tagline}</T><T muted>{g.minPlayers === g.maxPlayers ? g.maxPlayers : `${g.minPlayers} to ${g.maxPlayers}`} players</T><T muted>{time}</T></View></Row>
      {g.rules.map((r) => <View key={r.heading} style={{ gap: 2 }}><H size={19}>{r.heading}</H><T>{r.text}</T></View>)}
      <View style={{ gap: 2 }}><H size={19}>Leaving and running out of time</H><T>{g.matchSeconds ? '' : 'If your turn runs out a default move is made for you. Miss three in a row and you forfeit. '}If you lose connection you have about a minute to come back before you forfeit. A drawn staked game returns every stake in full.</T></View>
      {signedIn && <Button title="Play now" onPress={() => router.push(`/match?game=${game}`)} />}
    </Screen>
  );
}
