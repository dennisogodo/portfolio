import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { send } from '@/lib/api';
import { useApp, useFetch } from '@/lib/live';
import { C } from '@/theme';
import { Button, Card, Choice, Coins, Empty, Loading, Screen, T } from '@/ui';
import { money } from '@/lib/format';

const NAMES: Record<string, string> = { paystack: 'Paystack', flutterwave: 'Flutterwave', sandbox: 'Test payment' };
export default function Market() {
  const { me, toast } = useApp();
  const { data, error, reload } = useFetch<{ providers: string[]; packages: { id: string; name: string; coins: number; priceMinor: number | null; currency: string | null }[] }>('/packages');
  const [picked, setPicked] = useState<string | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  if (!data) return <Screen title="Get Boardcoins" back><Loading error={error} onRetry={reload} /></Screen>;
  const via = provider ?? data.providers[0], sale = data.packages.filter((p) => p.priceMinor);
  const chosen = sale.find((p) => p.id === picked);
  const buy = async () => {
    try {
      const r = await send('/payments', { packageId: picked, provider: via });
      if (Platform.OS === 'web') { window.location.href = r.checkoutUrl; return; }
      await WebBrowser.openBrowserAsync(r.checkoutUrl);
      router.replace(`/payment?reference=${r.reference}`);
    } catch (e) { toast((e as Error).message); }
  };
  return (
    <Screen title="Get Boardcoins" back>
      {!data.providers.length || !sale.length ? <Empty title="Boardcoins are not on sale yet" text="You can play every game for free in the meantime." action="Find a game" onAction={() => router.push('/match')} /> : <>
        <View style={{ gap: 10 }}>{sale.map((p) => { const on = p.id === picked; return (
          <Pressable key={p.id} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${p.name}, ${p.coins} Boardcoins, ${money(p.priceMinor!, p.currency!)}`} onPress={() => setPicked(p.id)} style={{ flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 16, backgroundColor: on ? C.greenLift : C.surface, borderWidth: 1.5, borderColor: on ? C.gold : C.surface }}>
            <View style={{ flex: 1, gap: 2 }}><T muted size={14}>{p.name}</T><Coins n={p.coins} size={20} /></View><T bold size={17}>{money(p.priceMinor!, p.currency!)}</T>
          </Pressable>); })}</View>
        {data.providers.length > 1 && <Choice value={via} onChange={setProvider} options={data.providers.map((p) => ({ value: p, label: NAMES[p] }))} />}
        {!me?.verified && <T color={C.gold}>Confirm your email before buying.</T>}
        <Button title={chosen ? `Pay ${money(chosen.priceMinor!, chosen.currency!)}` : 'Choose a package'} disabled={!chosen || !me?.verified} onPress={buy} />
      </>}
      <Card><T bold>About Boardcoins</T><T muted size={14}>Boardcoins are used inside Boardman to enter games. They are not money, cannot be sent to other people and cannot be exchanged for cash. Buy them to play, not as an investment.</T></Card>
    </Screen>
  );
}
