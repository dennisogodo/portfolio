import { Figtree_400Regular, Figtree_500Medium, Figtree_700Bold } from '@expo-google-fonts/figtree';
import { Marcellus_400Regular } from '@expo-google-fonts/marcellus';
import { useFonts } from 'expo-font';
import * as Linking from 'expo-linking';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { loadPrefs } from '@/lib/feedback';
import { AppProvider, useApp } from '@/lib/live';
import { C } from '@/theme';
import { T } from '@/ui';

void SplashScreen.preventAutoHideAsync();

export default function Root() {
  const [fonts, fontError] = useFonts({ Figtree_400Regular, Figtree_500Medium, Figtree_700Bold, Marcellus_400Regular });
  useEffect(() => { void loadPrefs(); }, []);
  if (!fonts && !fontError) return null;
  return <SafeAreaProvider><AppProvider><Shell /></AppProvider></SafeAreaProvider>;
}

function Shell() {
  const { ready, signedIn, notice } = useApp();
  const inset = useSafeAreaInsets();
  useEffect(() => { if (ready) void SplashScreen.hideAsync(); }, [ready]);
  // Someone who opens an invitation link before signing in is taken to the room afterwards.
  const invite = useRef<string | null>(null);
  const wasSignedIn = useRef<boolean | null>(null);
  useEffect(() => { void Linking.getInitialURL().then((u) => { invite.current = u?.match(/\/join\/([A-Za-z0-9]{6})/)?.[1] ?? null; }); }, []);
  useEffect(() => {
    if (!ready) return;
    if (signedIn && wasSignedIn.current === false && invite.current) {
      const code = invite.current;
      invite.current = null;
      setTimeout(() => router.push(`/join/${code}`), 0);
    }
    wasSignedIn.current = signedIn;
  }, [ready, signedIn]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.bg } }}>
        {/* The tabs send signed-out visitors to the welcome screen themselves. */}
        <Stack.Screen name="(tabs)" />
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="room/[id]" options={{ gestureEnabled: false }} />
          {['create', 'match', 'nearby', 'friends', 'notifications', 'settings', 'market', 'boardcoin', 'payment', 'verify', 'player/[id]', 'join/[code]'].map((n) => <Stack.Screen key={n} name={n} />)}
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="welcome" /><Stack.Screen name="login" /><Stack.Screen name="register" /><Stack.Screen name="forgot" />
        </Stack.Protected>
        <Stack.Screen name="rules/[game]" />
      </Stack>
      {notice && (
        <Pressable accessibilityRole="alert" onPress={notice.onPress} style={{ position: 'absolute', top: inset.top + 10, left: 14, right: 14, maxWidth: 520, alignSelf: 'center', backgroundColor: notice.kind === 'error' ? '#5A2523' : C.greenLift, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 12, boxShadow: '0 6px 20px rgba(0,0,0,0.4)' }}>
          <T bold>{notice.text}</T>{notice.onPress && <T size={13} color={C.gold} bold>Open</T>}
        </Pressable>
      )}
    </View>
  );
}
