import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { GameArt } from '@/GameArt';
import { useApp } from '@/lib/live';
import { C } from '@/theme';
import { Button, Loading, Row, Screen, T } from '@/ui';

export default function Games() {
  const { games } = useApp();
  return (
    <Screen title="Games">
      {!games.length && <Loading />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
        {games.map((g) => (
          <View key={g.id} style={{ flexBasis: '46%', flexGrow: 1, backgroundColor: C.surface, borderRadius: 18, overflow: 'hidden' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${g.name} rules`} onPress={() => router.push(`/rules/${g.id}`)} style={{ alignItems: 'center', backgroundColor: C.green, paddingVertical: 14 }}><View style={{ borderRadius: 12, overflow: 'hidden' }}><GameArt game={g.id} size={112} /></View></Pressable>
            <View style={{ padding: 12, gap: 8, flex: 1 }}>
              <View style={{ flex: 1 }}><T bold size={17}>{g.name}</T><T muted size={13}>{g.tagline}</T></View>
              <Row style={{ justifyContent: 'space-between' }}><T size={13}>{g.minPlayers === g.maxPlayers ? `${g.maxPlayers} players` : `${g.minPlayers} to ${g.maxPlayers} players`}</T>{g.live > 0 && <T size={13} color={C.success} bold>{g.live} live</T>}</Row>
              <Button small title="Play now" onPress={() => router.push(`/match?game=${g.id}`)} />
              <Button small kind="quiet" title="Challenge" onPress={() => router.push(`/create?game=${g.id}&stake=1`)} />
            </View>
          </View>
        ))}
      </View>
    </Screen>
  );
}
