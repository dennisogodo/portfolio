import { SHAPES, WHOT_DECK, type Shape } from '@boardman/engine';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { C, F } from '@/theme';
import { Button, Row, Sheet, T } from '@/ui';
import type { BoardProps } from './types';

const INK = '#7A2430';
export const ShapeIcon = ({ shape, size = 24, color = INK }: { shape: Shape; size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    {shape === 'circle' && <Circle cx={12} cy={12} r={9.5} fill={color} />}
    {shape === 'triangle' && <Path d="M12 2.5 22 21H2z" fill={color} />}
    {shape === 'cross' && <Path d="M9 2.5h6V9h6.5v6H15v6.5H9V15H2.5V9H9z" fill={color} />}
    {shape === 'square' && <Rect x={3} y={3} width={18} height={18} fill={color} />}
    {shape === 'star' && <Path d="M12 1.5l3.2 6.9 7.5.9-5.5 5.2 1.4 7.4L12 18.3l-6.6 3.6 1.4-7.4L1.3 9.3l7.5-.9z" fill={color} />}
    {shape === 'whot' && <Path d="M3 5l4 14 5-10 5 10 4-14" fill="none" stroke={color} strokeWidth={3.2} strokeLinejoin="round" />}
  </Svg>
);
export function CardFace({ id, w = 62, dim, lift }: { id: number; w?: number; dim?: boolean; lift?: boolean }) {
  const c = WHOT_DECK[id], h = w * 1.45;
  const n = <Text style={{ fontFamily: F.bold, fontSize: w * 0.25, lineHeight: w * 0.3, color: INK }}>{c.n}</Text>;
  return (
    <View style={{ width: w, height: h, borderRadius: w * 0.13, backgroundColor: '#FBF7EC', padding: w * 0.08, justifyContent: 'space-between', borderWidth: lift ? 2.5 : 1, borderColor: lift ? C.gold : '#C9BFA9', opacity: dim ? 0.55 : 1 }}>
      <View style={{ alignSelf: 'flex-start' }}>{n}</View>
      <View style={{ alignItems: 'center' }}><ShapeIcon shape={c.shape} size={w * 0.48} /></View>
      <View style={{ alignSelf: 'flex-end', transform: [{ rotate: '180deg' }] }}>{n}</View>
    </View>
  );
}
const Back = ({ w = 62 }: { w?: number }) => (
  <View style={{ width: w, height: w * 1.45, borderRadius: w * 0.13, backgroundColor: INK, borderWidth: 3, borderColor: '#FBF7EC', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontFamily: F.display, color: '#FBF7EC', fontSize: w * 0.27 }}>Whot</Text></View>
);
const label = (id: number) => { const c = WHOT_DECK[id]; return c.shape === 'whot' ? 'Whot 20' : `${c.shape} ${c.n}`; };

export function WhotTable({ view, seat, myTurn, width, names, send }: BoardProps) {
  const [ask, setAsk] = useState<number | null>(null);
  const big = Math.min(92, width * 0.24);
  const hand: number[] = [...view.hand].sort((a, b) => a - b);
  const w = Math.min(72, (width - 5 * 8 - 24) / 5);
  const tap = (id: number) => { if (WHOT_DECK[id].shape === 'whot') setAsk(id); else void send({ type: 'play', card: id }); };
  const pick = view.pending?.count ?? 1;
  return (
    <View style={{ gap: 16 }}>
      <View style={{ backgroundColor: C.green, borderRadius: 18, padding: 18, gap: 14 }}>
        <Row gap={24} style={{ justifyContent: 'center' }}>
          <Pressable testID="market" disabled={!myTurn} onPress={() => send({ type: 'draw' })} accessibilityRole="button" accessibilityLabel={`Market, ${view.marketCount} cards. Draw ${pick}`} style={{ alignItems: 'center', gap: 6 }}>
            <Back w={big} /><T size={13}>{view.marketCount} in market</T>
          </Pressable>
          <View style={{ alignItems: 'center', gap: 6 }} accessibilityLabel={`Call card: ${label(view.top)}`}><CardFace id={view.top} w={big} /><T size={13}>Call card</T></View>
        </Row>
        {view.called && <Row style={{ justifyContent: 'center' }}><T bold color={C.gold}>Needs</T><ShapeIcon shape={view.called} color={C.gold} size={22} /><T bold color={C.gold}>{view.called}</T></Row>}
        {view.pending && <T center bold color={C.gold}>{myTurn ? `Play a ${view.pending.n} to defend, or pick ${pick}` : `${names[view.turn]} must defend or pick ${pick}`}</T>}
        {view.last?.note ? <T center muted size={14}>{names[view.last.seat]}: {view.last.note}</T> : null}
      </View>
      {view.reveal ? view.reveal.map((h: number[], i: number) => h.length > 0 && <View key={i} style={{ gap: 6 }}><T muted size={14}>{names[i]} held</T><Row gap={6} style={{ flexWrap: 'wrap' }}>{h.map((id) => <CardFace key={id} id={id} w={44} />)}</Row></View>)
        : seat !== null && <>
          <Row style={{ flexWrap: 'wrap', justifyContent: 'center' }} gap={8}>
            {hand.map((id) => { const ok = view.playable.includes(id); return <Pressable key={id} testID={`card-${id}`} disabled={!ok} onPress={() => tap(id)} accessibilityRole="button" accessibilityLabel={`${label(id)}${ok ? ', playable' : ''}`}><CardFace id={id} w={w} dim={myTurn && !ok} lift={ok} /></Pressable>; })}
          </Row>
          <Button kind="green" title={pick > 1 ? `Pick ${pick} cards` : 'Go to market'} disabled={!myTurn} onPress={() => send({ type: 'draw' })} />
        </>}
      <Sheet open={ask !== null && myTurn} onClose={() => setAsk(null)} title="I need">
        <Row style={{ justifyContent: 'space-between' }}>
          {SHAPES.map((s) => <Pressable key={s} accessibilityRole="button" accessibilityLabel={s} onPress={() => { const card = ask!; setAsk(null); void send({ type: 'play', card, shape: s }); }} style={{ backgroundColor: '#FBF7EC', borderRadius: 12, padding: 11 }}><ShapeIcon shape={s} size={34} /></Pressable>)}
        </Row>
      </Sheet>
    </View>
  );
}
