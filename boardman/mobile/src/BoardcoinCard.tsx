import { router } from 'expo-router';
import { View } from 'react-native';
import { BoardcoinArt } from './fx';
import type { Boardcoin } from './lib/types';
import { C, F } from './theme';
import { Card, Icon, Row, T } from './ui';

export const Bar = ({ at }: { at: number }) => <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(at * 100) }} style={{ height: 10, borderRadius: 5, backgroundColor: C.line, overflow: 'hidden' }}><View style={{ width: `${Math.max(1.5, Math.min(100, at * 100))}%`, height: 10, borderRadius: 5, backgroundColor: C.gold }} /></View>;

/** Seven days of rewards; collected days are ticked. After day 7 the top rate simply continues. */
export function Week({ d }: { d: Boardcoin }) {
  const done = Math.min(7, d.streak), next = d.today ? -1 : Math.min(6, d.streak);
  return (
    <Row gap={5} style={{ alignItems: 'stretch' }}>{d.week.map((n, i) => { const on = i < done && i !== next; return (
      <View key={i} accessibilityLabel={`Day ${i + 1}, ${n} coins${on ? ', collected' : ''}`} style={{ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 7, borderRadius: 10, backgroundColor: on ? C.gold : 'rgba(0,0,0,0.25)', borderWidth: 1.5, borderColor: i === next ? C.gold : 'transparent' }}>
        <T size={11} color={on ? C.ink : C.onGreen}>Day {i + 1}</T>{on ? <Icon name="check" size={18} color={C.ink} /> : <T size={14} bold color={i === next ? C.gold : C.text} style={{ fontFamily: F.bold }}>{n}</T>}
      </View>); })}</Row>
  );
}

export function BoardcoinCard({ d }: { d: Boardcoin }) {
  const title = !d.era.base ? 'Boardcoin' : d.today ? `+${d.today} earned today` : `Play today, earn ${d.next}`;
  const sub = !d.era.base ? `You are a ${d.rank.name}` : d.today ? `Day ${d.streak} of your streak. Tomorrow pays ${d.next}.` : d.streak ? `Keep your ${d.streak}-day streak alive.` : 'Finish one game. That is the whole mining rig.';
  return (
    <Card onPress={() => router.push('/boardcoin')} label={`Boardcoin rewards. ${title}`} style={{ backgroundColor: C.green, padding: 16, gap: 12 }}>
      <Row gap={14}><BoardcoinArt size={62} /><View style={{ flex: 1 }}><T bold size={19} color={C.gold}>{title}</T><T size={14} color={C.onGreen}>{sub}</T></View></Row>
      {!!d.era.base && <Week d={d} />}
    </Card>
  );
}
