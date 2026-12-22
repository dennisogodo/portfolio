import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import Svg from 'react-native-svg';
import { ease, motion, native, Wood } from '@/fx';
import { C, F } from '@/theme';
import { Button, Row, Sheet, T } from '@/ui';
import { Piece } from './ChessPiece';
import type { BoardProps } from './types';

const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

/** Slides a piece from the square it left. Mounted fresh for every move. */
function Slide({ dx, dy, children }: { dx: number; dy: number; children: ReactNode }) {
  const v = useRef(new Animated.Value(motion.reduced ? 1 : 0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 240, easing: ease, useNativeDriver: native }).start(); }, [v]);
  return <Animated.View style={{ transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [dx, 0] }) }, { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] }) }, { scale: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.12, 1] }) }] }}>{children}</Animated.View>;
}

export function ChessBoard({ view, seat, myTurn, width, names, send }: BoardProps) {
  const [from, setFrom] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  useEffect(() => { setFrom(null); setPromo(null); }, [view.fen]);
  const rim = 17, cell = Math.floor((width - rim * 2) / 8), size = cell * 8 + rim * 2;
  const opened = useRef(view.moves.length).current; // no slide for the move that was already there
  const flip = seat === 1;
  const rows = (view.fen as string).split(' ')[0].split('/').map((r) => [...r].flatMap((c) => (/\d/.test(c) ? Array<string>(Number(c)).fill('') : [(c === c.toUpperCase() ? 'w' : 'b') + c.toLowerCase()])));
  const last = view.moves.at(-1);
  const legal: { from: string; to: string; promotion?: string }[] = view.legal;
  const targets = legal.filter((m) => m.from === from);
  const kingInCheck = view.check ? (view.turn === 0 ? 'wk' : 'bk') : '';

  const tap = (sq: string) => {
    const hit = targets.find((m) => m.to === sq);
    if (hit) {
      if (hit.promotion) return setPromo({ from: from!, to: sq });
      setFrom(null);
      return void send({ type: 'move', from: from!, to: sq });
    }
    setFrom(legal.some((m) => m.from === sq) && sq !== from ? sq : null);
  };
  const art = (p: string) => <Svg width={cell * 0.98} height={cell * 0.98} viewBox="0 0 45 45"><Piece code={p} /></Svg>;
  const order = flip ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  return (
    <View style={{ gap: 12, alignItems: 'center' }}>
      <View style={{ width: size, height: size, borderRadius: 10, padding: rim, boxShadow: '0 10px 24px rgba(0,0,0,0.5)' }}>
        <Wood w={size} h={size} tone="#6B3A1C" r={10} />
        {order.map((c, i) => <Text key={c} style={{ position: 'absolute', bottom: 1.5, left: rim + i * cell, width: cell, textAlign: 'center', fontFamily: F.bold, fontSize: 10.5, color: '#F3D9AE' }}>{'abcdefgh'[c]}</Text>)}
        {order.map((r, i) => <Text key={r} style={{ position: 'absolute', left: 0, top: rim + i * cell, width: rim, lineHeight: cell, textAlign: 'center', fontFamily: F.bold, fontSize: 10.5, color: '#F3D9AE' }}>{8 - r}</Text>)}
        {order.map((r) => (
          <View key={r} style={{ flexDirection: 'row', zIndex: last && Number(last.to[1]) === 8 - r ? 2 : 1 }}>
            {order.map((c) => {
              const sq = 'abcdefgh'[c] + (8 - r), p = rows[r][c];
              const light = (r + c) % 2 === 0, moved = last && (last.from === sq || last.to === sq);
              const target = targets.some((m) => m.to === sq);
              return (
                <Pressable key={sq} testID={sq} onPress={() => tap(sq)} accessibilityLabel={`${sq}${p ? `, ${p[0] === 'w' ? 'white' : 'black'} ${NAMES[p[1]]}` : ''}${target ? ', can move here' : ''}`}
                  style={{ width: cell, height: cell, zIndex: last?.to === sq ? 2 : 1, alignItems: 'center', justifyContent: 'center', borderWidth: 0.5, borderColor: 'rgba(60,25,5,0.25)', backgroundColor: from === sq ? C.gold : p && p === kingInCheck ? '#F0605A' : moved ? (light ? '#FFE48A' : '#DDA93C') : light ? '#F7DFB4' : '#B06A35' }}>
                  {!!p && (last?.to === sq && view.moves.length > opened ? <Slide key={view.moves.length} dx={('abcdefgh'.indexOf(last.from[0]) - c) * cell * (flip ? -1 : 1)} dy={(8 - Number(last.from[1]) - r) * cell * (flip ? -1 : 1)}>{art(p)}</Slide> : art(p))}
                  {target && <View style={{ position: 'absolute', width: p ? cell * 0.94 : cell * 0.3, height: p ? cell * 0.94 : cell * 0.3, borderRadius: cell, backgroundColor: p ? 'transparent' : 'rgba(8,107,79,0.65)', borderWidth: p ? 3 : 0, borderColor: 'rgba(8,107,79,0.85)' }} />}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
      {view.moves.length > 0 && <T muted size={13} lines={1}>{view.moves.slice(-6).map((m: any, i: number, a: any[]) => { const n = view.moves.length - a.length + i; return `${n % 2 ? '' : `${n / 2 + 1}. `}${m.san}`; }).join('  ')}</T>}
      {seat !== null && (view.drawOffer !== null && view.drawOffer !== seat ? (
        <Row><T bold style={{ flex: 1 }}>{names[view.drawOffer]} offers a draw</T><Button small title="Accept" onPress={() => send({ type: 'accept_draw' })} /><Button small kind="quiet" title="Decline" onPress={() => send({ type: 'decline_draw' })} /></Row>
      ) : <Button small kind="quiet" title={view.drawOffer === seat ? 'Draw offered' : 'Offer a draw'} disabled={view.drawOffer === seat} onPress={() => send({ type: 'offer_draw' })} />)}
      <Sheet open={!!promo && myTurn} onClose={() => setPromo(null)} title="Promote to">
        <Row style={{ justifyContent: 'space-around' }}>
          {['q', 'r', 'b', 'n'].map((p) => (
            <Pressable key={p} accessibilityRole="button" accessibilityLabel={NAMES[p]} onPress={() => { const m = promo!; setPromo(null); void send({ type: 'move', ...m, promotion: p }); }} style={{ backgroundColor: '#B06A35', borderRadius: 12, padding: 8 }}>
              <Svg width={56} height={56} viewBox="0 0 45 45"><Piece code={(seat === 0 ? 'w' : 'b') + p} /></Svg>
            </Pressable>
          ))}
        </Row>
      </Sheet>
    </View>
  );
}
