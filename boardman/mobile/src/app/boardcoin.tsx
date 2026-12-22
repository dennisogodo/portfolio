import * as Clipboard from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Platform, Share, View } from 'react-native';
import { Bar, Week } from '@/BoardcoinCard';
import { BoardcoinArt } from '@/fx';
import { api, APP_URL } from '@/lib/api';
import { useApp, useFetch } from '@/lib/live';
import type { Boardcoin } from '@/lib/types';
import { C, coins, F } from '@/theme';
import { Button, Card, Coins, H, Loading, Row, Screen, Section, T } from '@/ui';

const RANKS = ['Pawn', 'Knight', 'Bishop', 'Rook', 'Queen', 'King'];
const hours = (s: number) => (s >= 3600 ? `${Math.ceil(s / 3600)} hours` : `${Math.max(1, Math.ceil(s / 60))} minutes`);

export default function BoardcoinScreen() {
  const { toast } = useApp();
  const { data: d, error, reload, busy } = useFetch<Boardcoin>('/boardcoin');
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  if (!d) return <Screen title="Boardcoin" back><Loading error={error} onRetry={reload} /></Screen>;
  const { era, rank, pulse, teaser } = d;
  const brag = async () => {
    const text = `I'm a ${rank.name} on Boardman with ${coins(rank.earned)} Boardcoins earned by playing. Zero electricity wasted. #ProofOfPlay ${APP_URL}`;
    if (Platform.OS === 'web') { await Clipboard.setStringAsync(text); toast('Copied. Paste it anywhere', 'info'); } else await Share.share({ message: text });
  };
  const listen = async () => { try { await api('PUT', '/boardcoin/news', { on: !teaser!.listed }); await reload(); } catch (e) { toast((e as Error).message); } };
  return (
    <Screen title="Boardcoin" back onRefresh={reload} busy={busy}>
      <View style={{ alignItems: 'center', gap: 10, paddingTop: 6 }}>
        <BoardcoinArt size={150} />
        <H size={38} style={{ color: C.gold, textAlign: 'center' }}>Proof of Play</H>
        <T center size={17}>Other coins burn electricity. Yours takes a good opening and a little nerve.</T>
      </View>

      {!!era.base && <Card style={{ backgroundColor: C.green, padding: 18, gap: 14 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}><T bold size={18}>{d.today ? 'Earned today' : 'Up for grabs today'}</T><T color={C.onGreen} size={14}>{d.today ? `Next reward in ${hours(d.resetsIn)}` : 'Finish any game to collect it'}</T></View>
          <Coins n={d.today ?? d.next} size={28} />
        </Row>
        <Week d={d} />
        {!d.today && <Button title="Play and earn" onPress={() => router.push('/match')} />}
      </Card>}

      <Section title="Your standing">
        <Card style={{ gap: 12 }}>
          <Row style={{ justifyContent: 'space-between' }}><H size={30} style={{ color: C.gold }}>{rank.name}</H><View style={{ alignItems: 'flex-end' }}><Coins n={rank.earned} size={18} /><T muted size={13}>earned by playing</T></View></Row>
          <Bar at={rank.at ? (rank.earned - rank.from) / (rank.at - rank.from) : 1} />
          <Row style={{ justifyContent: 'space-between' }} gap={2}>{RANKS.map((r) => <T key={r} size={12} bold={r === rank.name} color={r === rank.name ? C.gold : C.muted}>{r}</T>)}</Row>
          <T muted size={14}>{rank.next ? `${coins(rank.at! - rank.earned)} more to become a ${rank.next}. Bought coins do not count: rank is earned at the board.` : 'Top of the board. Heavy is the head.'}</T>
          <Button small kind="quiet" icon="share" title="Share my rank" onPress={brag} />
        </Card>
      </Section>

      {!!era.base && <Section title={`Era ${era.number}`}>
        <Card style={{ gap: 12 }}>
          <T bold size={17}>Early boards earn more</T>
          <T muted>The daily reward starts at {era.base}. When players have earned {coins(era.size)} coins in this era, it drops to {era.next}{era.next < era.base ? ' and keeps halving from there' : ''}.</T>
          <Bar at={era.earned / era.size} />
          <T size={14} bold style={{ fontVariant: ['tabular-nums'] }}>{coins(era.earned)} of {coins(era.size)} earned</T>
        </Card>
      </Section>}

      <Section title="Live from the boards">
        <Card><View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>{([['Coins held by players', pulse.held], ['Earned by playing today', pulse.earnedToday], ['Players rewarded today', pulse.playersToday], ['Games in the last 24 hours', pulse.gamesToday]] as const).map(([l, n]) => <View key={l} style={{ width: '50%', paddingRight: 8 }}><T size={24} color={C.success} style={{ fontFamily: F.bold }}>{coins(n)}</T><T muted size={13}>{l}</T></View>)}</View></Card>
      </Section>

      {teaser && <Card style={{ borderWidth: 1.5, borderColor: C.gold, padding: 18, gap: 10 }}>
        <H size={26} style={{ color: C.gold }}>{teaser.title}</H>
        <T size={16}>{teaser.text}</T>
        <Button kind={teaser.listed ? 'quiet' : 'gold'} icon={teaser.listed ? 'check' : 'bell'} title={teaser.listed ? 'You are on the list' : 'Tell me first'} onPress={listen} />
      </Card>}
      {/* Fixed text on purpose: administrators can edit the teaser, not this. */}
      <T muted size={13}>Today Boardcoins are for playing on Boardman. They have no cash value and cannot be withdrawn, sold or sent to anyone. Plans can change and nothing about their future is promised, so play for the game, not as an investment.</T>
    </Screen>
  );
}
