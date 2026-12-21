import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg from 'react-native-svg';
import { C } from '@/theme';
import { Button, Row, Sheet, T } from '@/ui';
import { Piece } from './ChessPiece';
import type { BoardProps } from './types';

const NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export function ChessBoard({ view, seat, myTurn, width, names, send }: BoardProps) {
  const [from, setFrom] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string } | null>(null);
  useEffect(() => { setFrom(null); setPromo(null); }, [view.fen]);
  const cell = Math.floor(width / 8);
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
  const order = flip ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  return (
    <View style={{ gap: 12, alignItems: 'center' }}>
      <View style={{ width: cell * 8, height: cell * 8, borderRadius: 6, overflow: 'hidden' }}>
        {order.map((r) => (
          <View key={r} style={{ flexDirection: 'row' }}>
            {order.map((c) => {
              const sq = 'abcdefgh'[c] + (8 - r), p = rows[r][c];
              const light = (r + c) % 2 === 0, moved = last && (last.from === sq || last.to === sq);
              const target = targets.some((m) => m.to === sq);
              return (
                <Pressable key={sq} testID={sq} onPress={() => tap(sq)} accessibilityLabel={`${sq}${p ? `, ${p[0] === 'w' ? 'white' : 'black'} ${NAMES[p[1]]}` : ''}${target ? ', can move here' : ''}`}
                  style={{ width: cell, height: cell, alignItems: 'center', justifyContent: 'center', backgroundColor: from === sq ? C.gold : p && p === kingInCheck ? '#D98880' : moved ? (light ? '#E9DBA8' : '#B9A763') : light ? '#EFE9DA' : '#6F9079' }}>
                  {!!p && <Svg width={cell * 0.94} height={cell * 0.94} viewBox="0 0 45 45"><Piece code={p} /></Svg>}
                  {target && <View style={{ position: 'absolute', width: p ? cell * 0.94 : cell * 0.3, height: p ? cell * 0.94 : cell * 0.3, borderRadius: cell, backgroundColor: p ? 'transparent' : 'rgba(18,60,50,0.45)', borderWidth: p ? 3 : 0, borderColor: 'rgba(18,60,50,0.6)' }} />}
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
            <Pressable key={p} accessibilityRole="button" accessibilityLabel={NAMES[p]} onPress={() => { const m = promo!; setPromo(null); void send({ type: 'move', ...m, promotion: p }); }} style={{ backgroundColor: '#6F9079', borderRadius: 12, padding: 8 }}>
              <Svg width={56} height={56} viewBox="0 0 45 45"><Piece code={(seat === 0 ? 'w' : 'b') + p} /></Svg>
            </Pressable>
          ))}
        </Row>
      </Sheet>
    </View>
  );
}
