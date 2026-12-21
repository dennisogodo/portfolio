import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Ellipse } from 'react-native-svg';
import { C, F } from '@/theme';
import { Row, T } from '@/ui';
import type { BoardProps } from './types';

// Sunflower layout: any number of seeds sits naturally in a round pit.
const seedAt = (i: number, n: number): [number, number] => { const r = 27 * Math.sqrt((i + 0.4) / Math.max(n, 7)), a = i * 2.399; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; };
const TINT = ['#DAD5C3', '#C9C4AF', '#E6E1D2'];

export function AyoBoard({ view, seat, width, names, myTurn, send }: BoardProps) {
  const me = seat ?? 0;
  const mine = me === 0 ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11];
  const theirs = (me === 0 ? [6, 7, 8, 9, 10, 11] : [0, 1, 2, 3, 4, 5]).reverse(); // sowing runs right along the bottom, then left along the top
  const size = Math.floor((width - 24) / 6);
  const pit = (p: number, bottom: boolean) => {
    const n: number = view.pits[p], can = view.legal.includes(p), end = view.last?.end === p, start = view.last?.pit === p;
    return (
      <Pressable key={p} testID={`pit-${p}`} disabled={!can} onPress={() => send({ type: 'sow', pit: p })} accessibilityRole="button" accessibilityLabel={`${bottom ? 'Your' : 'Opponent'} pit with ${n} seeds${can ? ', can sow' : ''}`} style={{ width: size, alignItems: 'center', gap: 2 }}>
        {!bottom && <Text style={{ fontFamily: F.bold, fontSize: 15, color: '#F3E2C4' }}>{n}</Text>}
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Ellipse cx={50} cy={50} rx={45} ry={45} fill="#4A2A15" stroke={can ? C.gold : end ? '#F3E2C4' : '#8A5A32'} strokeWidth={can ? 6 : end ? 4 : 2} strokeDasharray={start ? '8 6' : undefined} />
          {Array.from({ length: Math.min(n, 24) }, (_, i) => { const [x, y] = seedAt(i, n); return <Circle key={i} cx={x} cy={y} r={7.5} fill={TINT[i % 3]} stroke="#6B6654" strokeWidth={1.2} />; })}
        </Svg>
        {bottom && <Text style={{ fontFamily: F.bold, fontSize: 15, color: '#F3E2C4' }}>{n}</Text>}
      </Pressable>
    );
  };
  const last = view.last;
  return (
    <View style={{ gap: 14 }}>
      <Row style={{ justifyContent: 'space-between' }}><T muted>{names[1 - me]}</T><T bold>{view.store[1 - me]} captured</T></Row>
      <View style={{ backgroundColor: '#7A4B27', borderRadius: 26, padding: 12, gap: 14, borderWidth: 3, borderColor: '#5E3819' }}>
        <View style={{ flexDirection: 'row' }}>{theirs.map((p) => pit(p, false))}</View>
        <View style={{ height: 2, backgroundColor: '#5E3819', marginHorizontal: 10 }} />
        <View style={{ flexDirection: 'row' }}>{mine.map((p) => pit(p, true))}</View>
      </View>
      <Row style={{ justifyContent: 'space-between' }}><T muted>{seat === null ? names[me] : 'You'}</T><T bold>{view.store[me]} captured</T></Row>
      <T center muted size={14}>{last ? `${names[last.seat]} sowed${last.captured ? ` and captured ${last.captured}` : ', no capture'}` : view.variant === 'relay' ? 'Relay rules' : 'Finish on 2 or 3 in an opponent’s pit to capture'}</T>
      {myTurn && <T center bold color={C.gold}>Choose a pit to sow</T>}
    </View>
  );
}
