import type { GameId } from '@boardman/engine';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { GameArt } from './GameArt';
import { useApp } from './lib/live';
import type { Stat } from './lib/types';
import { C } from './theme';
import { Card, Row, T } from './ui';

const BADGE: Record<string, [string, string]> = {
  first_win: ['First win', 'Win a game'], ten_wins: ['Regular', 'Win 10 games'], fifty_wins: ['Veteran', 'Win 50 games'], streak_5: ['On a run', 'Win five in a row'], all_rounder: ['All-rounder', 'Play all six games'], champion: ['Champion', 'Win a staked challenge'],
};
export const Badges = ({ earned }: { earned: string[] }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
    {Object.entries(BADGE).map(([k, [name, how]]) => { const on = earned.includes(k); return (
      <View key={k} accessibilityLabel={`${name}, ${on ? 'earned' : how}`} style={{ flexBasis: '30%', flexGrow: 1, alignItems: 'center', gap: 4, padding: 10, borderRadius: 14, backgroundColor: C.surface, opacity: on ? 1 : 0.5 }}>
        <Svg width={38} height={38} viewBox="0 0 24 24"><Path d="M12 2l3 2.2 3.7-.2.9 3.6 3 2.2L21.2 13l1.4 3.2-3 2.2-.9 3.6-3.7-.2L12 24l-3-2.2-3.7.2-.9-3.6-3-2.2L2.8 13 1.4 9.8l3-2.2.9-3.6L9 4.2z" transform="scale(.92) translate(1 -1)" fill={on ? C.gold : C.line} /><Path d="M7.5 12l3 3 6-6.5" fill="none" stroke={on ? C.green : C.muted} strokeWidth={2} strokeLinecap="round" /></Svg>
        <T bold size={13} center>{name}</T><T muted size={12} center>{how}</T>
      </View>); })}
  </View>
);
export function StatTable({ stats }: { stats: Stat[] }) {
  const { games } = useApp();
  if (!stats.length) return <Card><T muted>No finished games yet</T></Card>;
  const name = (g: GameId) => games.find((x) => x.id === g)?.name ?? g;
  return (
    <Card style={{ gap: 4 }}>
      {stats.map((s) => <Row key={s.game} style={{ minHeight: 48 }} gap={12}><View style={{ borderRadius: 8, overflow: 'hidden' }}><GameArt game={s.game} size={36} /></View><View style={{ flex: 1 }}><T bold>{name(s.game)}</T><T muted size={13}>{s.wins} won, {s.losses} lost{s.draws ? `, ${s.draws} drawn` : ''}</T></View><View style={{ alignItems: 'flex-end' }}><T bold>{s.rating}</T><T muted size={12}>rating</T></View></Row>)}
    </Card>
  );
}
