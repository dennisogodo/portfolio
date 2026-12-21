import { router } from 'expo-router';
import { View } from 'react-native';
import { GameArt } from '@/GameArt';
import { C } from '@/theme';
import { Button, H, Screen, T } from '@/ui';

export default function Welcome() {
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', gap: 26 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', borderRadius: 18, overflow: 'hidden', alignSelf: 'center', width: 300 }}>
          {(['chess', 'ludo', 'whot', 'scrabble', 'monopoly', 'ayo'] as const).map((g) => <GameArt key={g} game={g} size={100} />)}
        </View>
        <View style={{ gap: 8 }}>
          <H size={44} style={{ color: C.gold }}>Boardman</H>
          <T size={18}>Six classic board games, played live against real people.</T>
        </View>
        <View style={{ gap: 10 }}>
          <Button title="Create an account" onPress={() => router.push('/register')} />
          <Button kind="quiet" title="Sign in" onPress={() => router.push('/login')} />
        </View>
      </View>
    </Screen>
  );
}
