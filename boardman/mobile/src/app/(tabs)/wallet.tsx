import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { BoardcoinArt } from '@/fx';
import { get } from '@/lib/api';
import { money, when } from '@/lib/format';
import { useApp, useFetch } from '@/lib/live';
import { C, coins, F } from '@/theme';
import { Button, Card, Choice, Coins, Empty, H, Loading, Row, Screen, Section, T } from '@/ui';

const KIND: Record<string, string> = { purchase: 'Purchase', bonus: 'Bonus', play_reward: 'Proof of Play', stake_lock: 'Stake reserved', stake_refund: 'Stake returned', stake_loss: 'Reserved stake used', winnings: 'Winnings', adjustment: 'Adjustment', purchase_reversal: 'Purchase reversed' };
interface Tx { id: number; kind: string; available: number; locked: number; balance: number; commission: number | null; note: string; room: string | null; at: string }

export default function Wallet() {
  const { me, refresh } = useApp();
  const w = useFetch<{ available: number; locked: number; winnings: number; staked: number; lockedStakes: { id: string; gameName: string; amount: number; status: string }[] }>('/wallet');
  const [tab, setTab] = useState<'activity' | 'payments'>('activity');
  const [tx, setTx] = useState<Tx[] | null>(null);
  const [more, setMore] = useState(false);
  const pay = useFetch<any[]>(tab === 'payments' ? '/payments' : null);
  const load = useCallback(async (before?: number) => { const r = await get<Tx[]>(`/wallet/transactions${before ? `?before=${before}` : ''}`); setTx((o) => (before && o ? [...o, ...r] : r)); setMore(r.length === 40); }, []);
  const reload = useCallback(() => { void w.reload(); void load().catch(() => {}); }, [w.reload, load]);
  useFocusEffect(reload);
  useEffect(() => { reload(); }, [me?.available, me?.locked, reload]);
  const d = w.data;
  return (
    <Screen title="Wallet" onRefresh={() => { reload(); void refresh(); }} busy={w.busy}>
      {!d ? <Loading error={w.error} onRetry={reload} /> : <>
        <View style={{ backgroundColor: C.green, borderRadius: 20, padding: 20, gap: 16 }}>
          <Row><View style={{ flex: 1 }}><T color={C.onGreen}>Available Boardcoins</T><H size={42} style={{ color: C.gold, fontFamily: F.bold }}>{coins(d.available)}</H></View><BoardcoinArt size={76} /></Row>
          <Row style={{ justifyContent: 'space-between' }}>{([['Total', d.available + d.locked], ['In play', d.locked], ['Won so far', d.winnings]] as const).map(([l, n]) => <View key={l}><T size={13} color={C.onGreen}>{l}</T><T bold size={17}>{coins(n)}</T></View>)}</Row>
          <Row><Button style={{ flex: 1 }} title="Earn" onPress={() => router.push('/boardcoin')} /><Button style={{ flex: 1 }} kind="green" title="Buy" onPress={() => router.push('/market')} /></Row>
        </View>
        {d.lockedStakes.length > 0 && <Section title="Stakes in play">{d.lockedStakes.map((s) => <Card key={s.id} onPress={() => router.push(`/room/${s.id}`)} label={`${s.gameName} stake`}><Row style={{ justifyContent: 'space-between' }}><View><T bold>{s.gameName}</T><T muted size={13}>{s.status === 'active' ? 'Game in progress' : 'Waiting to start'}</T></View><Coins n={s.amount} /></Row></Card>)}</Section>}
      </>}
      <Choice value={tab} onChange={setTab} options={[{ value: 'activity', label: 'Activity' }, { value: 'payments', label: 'Payments' }]} />
      {tab === 'activity' ? (tx === null ? <Loading /> : !tx.length ? <Empty title="No activity yet" text="Purchases, stakes, refunds and winnings are listed here." /> : <Card style={{ gap: 0 }}>
        {tx.map((t, i) => { return (
          <Pressable key={t.id} disabled={!t.room} accessibilityRole={t.room ? 'button' : undefined} onPress={() => router.push(`/room/${t.room}`)} style={{ paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderColor: C.line, flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}><T bold>{KIND[t.kind]}</T><T muted size={13}>{when(t.at)}{t.commission !== null ? `. Boardman commission ${coins(t.commission)}` : t.kind === 'adjustment' ? `. ${t.note}` : ''}</T></View>
            <View style={{ alignItems: 'flex-end' }}>{t.available ? <T bold color={t.available > 0 ? C.success : C.text}>{t.available > 0 ? '+' : ''}{coins(t.available)}</T> : <T muted size={14}>{coins(Math.abs(t.locked))}</T>}<T muted size={13}>{coins(t.balance)}</T></View>
          </Pressable>); })}
        {more && <Button small kind="quiet" title="Show more" onPress={() => load(tx.at(-1)!.id)} />}
      </Card>) : !pay.data ? <Loading error={pay.error} onRetry={pay.reload} /> : !pay.data.length ? <Empty title="No payments yet" /> : pay.data.map((p) => (
        <Card key={p.id} onPress={() => router.push(`/payment?reference=${p.reference}`)} label={`Payment ${p.reference}`}><Row style={{ justifyContent: 'space-between' }}><View><T bold>{p.package}, {coins(p.coins)} coins</T><T muted size={13}>{when(p.createdAt)}</T></View><View style={{ alignItems: 'flex-end' }}><T bold>{money(p.amountMinor, p.currency)}</T><T size={13} color={p.status === 'paid' ? C.success : p.status === 'pending' ? C.muted : C.errorText}>{p.status}</T></View></Row></Card>))}
    </Screen>
  );
}
