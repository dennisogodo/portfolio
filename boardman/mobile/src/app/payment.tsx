import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { send } from '@/lib/api';
import { useApp } from '@/lib/live';
import { C, coins } from '@/theme';
import { Button, Card, H, Loading, Row, Screen, T } from '@/ui';
import { money, when } from '@/lib/format';

export default function Payment() {
  const { reference } = useLocalSearchParams<{ reference: string }>();
  const { refresh } = useApp();
  const [p, setP] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const check = useCallback(async () => { try { setP(await send(`/payments/${reference}/check`)); setError(null); await refresh(); } catch (e) { setError((e as Error).message); } }, [reference, refresh]);
  useEffect(() => { void check(); }, [check]);
  const pending = p?.status === 'pending';
  useEffect(() => { if (!pending) return; const t = setInterval(check, 6000); return () => clearInterval(t); }, [pending, check]);
  if (!p) return <Screen title="Payment" back><Loading error={error} onRetry={check} /></Screen>;
  const head = { paid: ['Payment confirmed', `${coins(p.coins)} Boardcoins are in your wallet.`], pending: ['Waiting for confirmation', 'Your coins arrive as soon as the payment provider confirms.'], failed: ['Payment did not go through', 'You have not received coins for this payment.'], mismatch: ['Payment under review', 'The amount did not match. Contact support with the reference below.'], reversed: ['Payment reversed', ''] }[p.status as 'paid'];
  return (
    <Screen title="Receipt" back>
      <View><H size={28} style={{ color: p.status === 'paid' ? C.success : C.text }}>{head[0]}</H><T>{head[1]}</T></View>
      <Card>{([['Package', `${p.package}, ${coins(p.coins)} Boardcoins`], ['Amount', money(p.amountMinor, p.currency)], ['Paid with', p.provider], ['Reference', p.reference], ['Provider reference', p.providerRef ?? 'Not yet'], ['Date', when(p.paidAt ?? p.createdAt)]]).map(([k, v]) => <Row key={k} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}><T muted>{k}</T><T bold style={{ flexShrink: 1, textAlign: 'right' }}>{v}</T></Row>)}</Card>
      {pending && <Button title="Check again" onPress={check} />}
      <Button kind="quiet" title="Go to wallet" onPress={() => router.replace('/wallet')} />
    </Screen>
  );
}
