import { LUDO_HOME, LUDO_SAFE, LUDO_STARTS } from '@boardman/engine';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { C, SEAT } from '@/theme';
import { Button, Row, T } from '@/ui';
import type { BoardProps } from './types';

type RC = [number, number];
const line = (a: RC, b: RC): RC[] => {
  const n = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + (Math.sign(b[0] - a[0]) * i), a[1] + (Math.sign(b[1] - a[1]) * i)]);
};
/** The 52 shared squares as [row, column] on a 15 x 15 grid; index 0 is red's start. */
const TRACK: RC[] = [
  ...line([6, 1], [6, 5]), ...line([5, 6], [0, 6]), [0, 7], ...line([0, 8], [5, 8]), ...line([6, 9], [6, 14]), [7, 14],
  ...line([8, 14], [8, 9]), ...line([9, 8], [14, 8]), [14, 7], ...line([14, 6], [9, 6]), ...line([8, 5], [8, 0]), [7, 0], [6, 0],
];
const COLUMN: RC[][] = [line([7, 1], [7, 5]), line([1, 7], [5, 7]), line([7, 13], [7, 9]), line([13, 7], [9, 7])];
const YARD: RC[] = [[0, 0], [0, 9], [9, 9], [9, 0]];
const HOME: RC[] = [[7, 6.1], [6.1, 7], [7, 7.9], [7.9, 7]];

function place(color: number, p: number, i: number): RC {
  if (p === -1) return [YARD[color][0] + 1.5 + (i >> 1) * 2, YARD[color][1] + 1.5 + (i % 2) * 2];
  if (p === LUDO_HOME) return HOME[color];
  return p > 50 ? COLUMN[color][p - 51] : TRACK[(LUDO_STARTS[color] + p) % 52];
}
const PIPS: Record<number, [number, number][]> = {
  1: [[2, 2]], 2: [[1, 1], [3, 3]], 3: [[1, 1], [2, 2], [3, 3]], 4: [[1, 1], [3, 1], [1, 3], [3, 3]], 5: [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]], 6: [[1, 1], [3, 1], [1, 2], [3, 2], [1, 3], [3, 3]],
};
export const Die = ({ n, size = 54 }: { n: number | null; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 4 4" accessibilityLabel={n ? `Die shows ${n}` : 'Die not rolled'}><Rect x={0.1} y={0.1} width={3.8} height={3.8} rx={0.8} fill={C.ivory} opacity={n ? 1 : 0.35} />{n && PIPS[n].map(([x, y]) => <Circle key={`${x}${y}`} cx={x} cy={y} r={0.36} fill={C.ink} />)}</Svg>
);

export function LudoBoard({ view, seat, myTurn, width, names, send }: BoardProps) {
  const cell = width / 15;
  const board = useMemo(() => (
    <Svg width={width} height={width} viewBox="0 0 15 15">
      <Rect width={15} height={15} fill={C.ivory} />
      {YARD.map(([r, c], i) => <G key={i}><Rect x={c} y={r} width={6} height={6} fill={SEAT[i]} /><Rect x={c + 0.8} y={r + 0.8} width={4.4} height={4.4} rx={0.6} fill={C.ivory} />
        {[0, 1, 2, 3].map((k) => <Circle key={k} cx={c + 2 + (k % 2) * 2} cy={r + 2 + (k >> 1) * 2} r={0.62} fill={SEAT[i]} opacity={0.35} />)}</G>)}
      {TRACK.map(([r, c], i) => { const start = LUDO_STARTS.indexOf(i); return <G key={i}><Rect x={c} y={r} width={1} height={1} fill={start >= 0 ? SEAT[start] : C.ivory} stroke="#A9A28F" strokeWidth={0.03} />
        {LUDO_SAFE.includes(i) && <Path d="M.5 .15l.11.23.25.03-.19.17.06.25-.23-.13-.23.13.06-.25-.19-.17.25-.03z" transform={`translate(${c} ${r})`} fill={start >= 0 ? C.ivory : '#8A8370'} />}</G>; })}
      {COLUMN.map((cells, i) => cells.map(([r, c]) => <Rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill={SEAT[i]} stroke="#A9A28F" strokeWidth={0.03} />))}
      <Path d="M6 6v3l1.5-1.5z" fill={SEAT[0]} /><Path d="M6 6h3L7.5 7.5z" fill={SEAT[1]} /><Path d="M9 6v3L7.5 7.5z" fill={SEAT[2]} /><Path d="M6 9h3L7.5 7.5z" fill={SEAT[3]} />
    </Svg>
  ), [width]);
  // Tokens sharing a square are fanned out so each can be tapped.
  const spots = (view.tokens as number[][]).flatMap((ts, st) => (view.out[st] ? [] : ts.map((p, i) => ({ st, i, p, at: place(view.colors[st], p, i) }))));
  const crowd = new Map<string, typeof spots>();
  spots.forEach((t) => { const k = t.at.join(); crowd.set(k, [...(crowd.get(k) ?? []), t]); });
  const mustRoll = myTurn && view.phase === 'roll';
  return (
    <View style={{ gap: 14 }}>
      <View style={{ width, height: width, borderRadius: 10, overflow: 'hidden' }}>
        {board}
        {spots.map((t) => {
          const group = crowd.get(t.at.join())!, k = group.indexOf(t), many = group.length > 1;
          const can = t.st === seat && view.legal.includes(t.i);
          const size = cell * (many ? 0.7 : 0.86), off = many ? ((k - (group.length - 1) / 2) * cell * 0.34) : 0;
          return (
            <Pressable key={`${t.st}${t.i}`} testID={`token-${t.st}-${t.i}`} disabled={!can} hitSlop={can ? 8 : 0} onPress={() => send({ type: 'move', token: t.i })} accessibilityLabel={`${names[t.st]} token ${t.i + 1}${can ? ', can move' : ''}`}
              style={{ position: 'absolute', left: (t.at[1] + 0.5) * cell - size / 2 + off, top: (t.at[0] + 0.5) * cell - size / 2, width: size, height: size, borderRadius: size, backgroundColor: SEAT[view.colors[t.st]], borderWidth: can ? 3 : 2, borderColor: can ? '#111' : C.ivory, zIndex: can ? 5 : 1,
                ...(can ? { boxShadow: `0 0 0 3px ${C.gold}` } : { boxShadow: '0 1px 3px rgba(0,0,0,0.5)' }) }}>
              <View style={{ flex: 1, margin: size * 0.14, borderRadius: size, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.55)' }} />
            </Pressable>
          );
        })}
      </View>
      <Row gap={16} style={{ minHeight: 58 }}>
        <Die n={view.die ?? view.last?.die ?? null} />
        <View style={{ flex: 1 }}>
          {view.last ? <><T bold>{names[view.last.seat]} rolled {view.last.die}</T>{!!view.last.note && <T muted size={14}>{view.last.note}</T>}</> : <T muted>Roll a six to bring a token out</T>}
          {myTurn && view.phase === 'move' && <T color={C.gold} bold size={14}>Tap a highlighted token</T>}
        </View>
        {seat !== null && <Button title="Roll" disabled={!mustRoll} onPress={() => send({ type: 'roll' })} style={{ minWidth: 104 }} />}
      </Row>
    </View>
  );
}
