import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, RadialGradient, Stop } from 'react-native-svg';
import { motion, useUid, Wood } from '@/fx';
import { C, F } from '@/theme';
import { Row, T } from '@/ui';
import type { BoardProps } from './types';

// Sunflower layout: any number of seeds sits naturally in a round pit.
const seedAt = (i: number, n: number): [number, number] => { const r = 27 * Math.sqrt((i + 0.4) / Math.max(n, 7)), a = i * 2.399; return [50 + r * Math.cos(a), 50 + r * Math.sin(a)]; };

/** The pits as they look while the last move is being sown, one seed at a time. */
function useSowing(view: any): { pits: number[]; hand: number | null } {
  const [frame, setFrame] = useState<{ pits: number[]; hand: number | null }>({ pits: view.pits, hand: null });
  const before = useRef<number[]>(view.pits), key = view.pits.join();
  useEffect(() => {
    const from = before.current, last = view.last;
    before.current = view.pits;
    if (from.join() === key) return;
    const rest = { pits: view.pits, hand: null };
    if (!last || motion.reduced || !from[last.pit]) return setFrame(rest);
    const frames: typeof frame[] = [], now = [...from];
    let left = now[last.pit], at = last.pit;
    now[last.pit] = 0;
    frames.push({ pits: [...now], hand: at });
    while (left > 0) { at = (at + 1) % 12; if (at === last.pit) continue; now[at]++; left--; frames.push({ pits: [...now], hand: at }); }
    let i = 0;
    const t = setInterval(() => { if (i < frames.length) setFrame(frames[i++]); else { clearInterval(t); setFrame(rest); } }, 150);
    return () => { clearInterval(t); setFrame(rest); };
  }, [key]);
  return frame;
}
function Pit({ n, size, can, mark, hot }: { n: number; size: number; can: boolean; mark: boolean; hot: boolean }) {
  const uid = useUid();
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id={`pit${uid}`} cx="50%" cy="62%" r="60%"><Stop offset="0" stopColor="#7A421B" /><Stop offset="0.6" stopColor="#4A230A" /><Stop offset="1" stopColor="#1F0C02" /></RadialGradient>
        <RadialGradient id={`seed${uid}`} cx="34%" cy="28%" r="78%"><Stop offset="0" stopColor="#FFFFFF" /><Stop offset="0.35" stopColor="#CFE0CB" /><Stop offset="1" stopColor="#5F7A64" /></RadialGradient>
      </Defs>
      <Circle cx={50} cy={52} r={47} fill="#E09A55" opacity={0.55} /><Circle cx={50} cy={50} r={45} fill={`url(#pit${uid})`} stroke={hot ? '#FFF3C4' : can ? C.gold : mark ? '#FFE3B0' : '#5A2C0D'} strokeWidth={hot || can ? 6 : mark ? 4 : 2} />
      {Array.from({ length: Math.min(n, 24) }, (_, i) => { const [x, y] = seedAt(i, n); return <G key={i}><Ellipse cx={x + 1.5} cy={y + 3} rx={8.5} ry={7.5} fill="#000" opacity={0.4} /><Ellipse cx={x} cy={y} rx={8.600} ry={7.800} fill={`url(#seed${uid})`} stroke="#3F5645" strokeWidth={0.7} transform={`rotate(${(i * 47) % 180} ${x} ${y})`} /></G>; })}
    </Svg>
  );
}

export function AyoBoard({ view, seat, width, names, myTurn, send }: BoardProps) {
  const me = seat ?? 0;
  const mine = me === 0 ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11];
  const theirs = (me === 0 ? [6, 7, 8, 9, 10, 11] : [0, 1, 2, 3, 4, 5]).reverse(); // sowing runs right along the bottom, then left along the top
  const { pits, hand } = useSowing(view);
  const size = Math.floor((width - 28) / 6), high = size * 2 + 104;
  const count = (n: number) => <Text style={{ fontFamily: F.bold, fontSize: 16, lineHeight: 20, color: '#FFEBC8' }}>{n}</Text>;
  const pit = (p: number, bottom: boolean) => {
    const can = view.legal.includes(p);
    return (
      <Pressable key={p} testID={`pit-${p}`} disabled={!can} onPress={() => send({ type: 'sow', pit: p })} accessibilityRole="button" accessibilityLabel={`${bottom ? 'Your' : 'Opponent'} pit with ${view.pits[p]} seeds${can ? ', can sow' : ''}`} style={{ width: size, alignItems: 'center', gap: 2 }}>
        {!bottom && count(pits[p])}<Pit n={pits[p]} size={size} can={can} mark={view.last?.end === p} hot={hand === p} />{bottom && count(pits[p])}
      </Pressable>
    );
  };
  const last = view.last;
  return (
    <View style={{ gap: 14 }}>
      <Row style={{ justifyContent: 'space-between' }}><T muted>{names[1 - me]}</T><T bold>{view.store[1 - me]} captured</T></Row>
      <View style={{ width, height: high, borderRadius: 34, padding: 14, justifyContent: 'space-between', boxShadow: '0 12px 26px rgba(0,0,0,0.55)' }}>
        <Wood w={width} h={high} tone="#A85A22" r={34} />
        <View style={{ flexDirection: 'row' }}>{theirs.map((p) => pit(p, false))}</View>
        <View style={{ height: 5, borderRadius: 3, backgroundColor: '#5A2C0D', borderBottomWidth: 1.5, borderColor: '#E09A55', marginHorizontal: 12 }} />
        <View style={{ flexDirection: 'row' }}>{mine.map((p) => pit(p, true))}</View>
      </View>
      <Row style={{ justifyContent: 'space-between' }}><T muted>{seat === null ? names[me] : 'You'}</T><T bold>{view.store[me]} captured</T></Row>
      <T center muted size={14}>{last ? `${names[last.seat]} sowed${last.captured ? ` and captured ${last.captured}` : ', no capture'}` : view.variant === 'relay' ? 'Relay rules' : 'Finish on 2 or 3 in an opponent’s pit to capture'}</T>
      {myTurn && <T center bold color={C.gold}>Choose a pit to sow</T>}
    </View>
  );
}
