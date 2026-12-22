import { LUDO_HOME, LUDO_SAFE, LUDO_STARTS } from '@boardman/engine';
import { useMemo, useRef } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Dice, Fade, useUid, Walker, Wood } from '@/fx';
import { C, SEAT, shade } from '@/theme';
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
/** A turned wooden pawn, lacquered in the player's colour. */
export function Pawn({ color, w }: { color: string; w: number }) {
  const k = useUid(), edge = shade(color, -0.55);
  return (
    <Svg width={w} height={w * 1.5} viewBox="0 0 40 60">
      <Defs>
        <RadialGradient id={`pawnHead${k}`} cx="35%" cy="28%" r="75%"><Stop offset="0" stopColor={shade(color, 0.75)} /><Stop offset="0.4" stopColor={color} /><Stop offset="1" stopColor={shade(color, -0.45)} /></RadialGradient>
        <Fade id={`pawnBody${k}`} flat from={shade(color, 0.3)} to={shade(color, -0.45)} />
      </Defs>
      <Ellipse cx={22} cy={53} rx={17} ry={6} fill="#000" opacity={0.3} />
      <Path d="M5 49c0-5 8-7 10-14l2.500-11h5L25 35c2 7 10 9 10 14 0 4-7 7-15 7S5 53 5 49z" fill={`url(#pawnBody${k})`} stroke={edge} strokeWidth={1} />
      <Path d="M9 47c3-3 7-6 8-14" stroke="#fff" strokeOpacity={0.5} strokeWidth={2} strokeLinecap="round" fill="none" />
      <Ellipse cx={20} cy={25} rx={8} ry={3} fill={color} stroke={edge} strokeWidth={0.8} />
      <Circle cx={20} cy={14} r={10.500} fill={`url(#pawnHead${k})`} stroke={edge} strokeWidth={1} /><Ellipse cx={16} cy={9.500} rx={3.600} ry={2.400} fill="#fff" opacity={0.75} />
    </Svg>
  );
}
const PAPER = '#FFFBF0', LINE = '#7D7466';
const STAR = 'M.5 .12l.12.25.28.04-.2.19.05.28-.25-.13-.25.13.05-.28-.2-.19.28-.04z';
const ARROW: [RC, number][] = [[[6, 0], 0], [[0, 8], 90], [[8, 14], 180], [[14, 6], 270]];

function BoardArt({ size }: { size: number }) {
  const uid = useUid();
  return (
    <Svg width={size} height={size} viewBox="0 0 15 15">
      <Defs>{SEAT.map((c, i) => <Fade key={i} id={`yard${i}${uid}`} from={shade(c, 0.18)} to={shade(c, -0.18)} />)}
        <RadialGradient id={`well${uid}`} cx="50%" cy="40%" r="60%"><Stop offset="0" stopColor="#000" stopOpacity={0.28} /><Stop offset="1" stopColor="#000" stopOpacity={0.05} /></RadialGradient></Defs>
      <Rect width={15} height={15} fill={PAPER} />
      {YARD.map(([r, c], i) => <G key={i}><Rect x={c} y={r} width={6} height={6} fill={`url(#yard${i}${uid})`} /><Rect x={c + 0.72} y={r + 0.8} width={4.56} height={4.560} rx={0.9} fill="#000" opacity={0.22} /><Rect x={c + 0.72} y={r + 0.72} width={4.56} height={4.56} rx={0.9} fill={PAPER} />
        {[0, 1, 2, 3].map((k) => <G key={k}><Circle cx={c + 2 + (k % 2) * 2} cy={r + 2 + (k >> 1) * 2} r={0.78} fill={SEAT[i]} /><Circle cx={c + 2 + (k % 2) * 2} cy={r + 2 + (k >> 1) * 2} r={0.6} fill={shade(SEAT[i], 0.45)} /><Circle cx={c + 2 + (k % 2) * 2} cy={r + 2 + (k >> 1) * 2} r={0.6} fill={`url(#well${uid})`} /></G>)}</G>)}
      {TRACK.map(([r, c], i) => { const start = LUDO_STARTS.indexOf(i); return <G key={i}><Rect x={c} y={r} width={1} height={1} fill={start >= 0 ? SEAT[start] : PAPER} stroke={LINE} strokeWidth={0.035} />
        {LUDO_SAFE.includes(i) && <Path d={STAR} transform={`translate(${c} ${r})`} fill={start >= 0 ? '#fff' : '#C9BC9C'} stroke={start >= 0 ? 'none' : LINE} strokeWidth={0.025} />}</G>; })}
      {COLUMN.map((cells, i) => cells.map(([r, c]) => <Rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill={SEAT[i]} stroke={LINE} strokeWidth={0.035} />))}
      {ARROW.map(([[r, c], deg], i) => <Path key={i} d="M-.32-.09H.05V-.28L.34 0 .05.28V.09H-.32z" transform={`translate(${c + 0.5} ${r + 0.5 + (i === 0 ? 1 : i === 2 ? -1 : 0)}) translate(${i === 1 ? -1 : i === 3 ? 1 : 0} 0) rotate(${deg})`} fill={SEAT[i]} />)}
      <Path d="M6 6v3l1.500-1.500z" fill={`url(#yard0${uid})`} /><Path d="M6 6h3L7.500 7.500z" fill={`url(#yard1${uid})`} /><Path d="M9 6v3L7.500 7.500z" fill={`url(#yard2${uid})`} /><Path d="M6 9h3L7.500 7.500z" fill={`url(#yard3${uid})`} /><Path d="M6 6l3 3M9 6L6 9M6 6h3v3H6z" stroke="#fff" strokeWidth={0.06} fill="none" />
      <Circle cx={7.5} cy={7.5} r={0.42} fill={C.gold} stroke="#fff" strokeWidth={0.08} />
    </Svg>
  );
}

export function LudoBoard({ view, session, seat, myTurn, width, names, send }: BoardProps) {
  const rim = 9, inner = width - rim * 2, cell = inner / 15;
  const board = useMemo(() => <BoardArt size={inner} />, [inner]);
  // Tokens sharing a square are fanned out so each can be tapped.
  const spots = (view.tokens as number[][]).flatMap((ts, st) => (view.out[st] ? [] : ts.map((p, i) => ({ st, i, p, at: place(view.colors[st], p, i) }))));
  const crowd = new Map<string, typeof spots>();
  spots.forEach((t) => { const k = t.at.join(); crowd.set(k, [...(crowd.get(k) ?? []), t]); });
  const mustRoll = myTurn && view.phase === 'roll';
  // A version that produced a roll leaves the die on the table or notes why nothing could move.
  const roll = useRef(0);
  if (view.phase === 'move' || /^(No move|Three sixes)/.test(view.last?.note ?? '')) roll.current = session.version;
  const w = cell * 1.02;
  return (
    <View style={{ gap: 14 }}>
      <View key={width} style={{ width, height: width, borderRadius: 12, boxShadow: '0 10px 24px rgba(0,0,0,0.5)' }}>
        <Wood w={width} h={width} tone="#9A5A2A" r={12} />
        <View style={{ position: 'absolute', left: rim, top: rim, width: inner, height: inner }}>
          <View style={{ borderRadius: 4, overflow: 'hidden' }}>{board}</View>
          {spots.map((t) => {
            const group = crowd.get(t.at.join())!, k = group.indexOf(t), many = group.length > 1;
            const can = t.st === seat && view.legal.includes(t.i), color = view.colors[t.st];
            const off = many ? (k - (group.length - 1) / 2) * cell * 0.36 : 0;
            return (
              <Walker key={`${t.st}${t.i}`} at={t.p} wait={t.p === -1 ? 600 : 0} style={{ zIndex: Math.round(t.at[0] * 4) + k + (can ? 100 : 1) }}
                spot={(p) => { const [r, c] = place(color, p, t.i); return { x: (c + 0.5) * cell - w / 2, y: (r + 0.5) * cell - w * 1.22 }; }}
                path={(a, b) => (a >= 0 && b > a ? Array.from({ length: b - a }, (_, i) => a + i + 1) : [b])}>
                <Pressable testID={`token-${t.st}-${t.i}`} disabled={!can} hitSlop={can ? 6 : 0} onPress={() => send({ type: 'move', token: t.i })} accessibilityLabel={`${names[t.st]} token ${t.i + 1}${can ? ', can move' : ''}`} style={{ marginLeft: off }}>
                  {can && <View style={{ position: 'absolute', left: -w * 0.08, bottom: -w * 0.1, width: w * 1.16, height: w * 0.62, borderRadius: w, borderWidth: 3, borderColor: '#fff', backgroundColor: C.gold, boxShadow: `0 0 10px 3px ${C.gold}` }} />}
                  <Pawn color={SEAT[color]} w={w} />
                </Pressable>
              </Walker>
            );
          })}
        </View>
      </View>
      <Row gap={16} style={{ minHeight: 64, backgroundColor: C.surface, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 }}>
        <Dice n={view.die ?? view.last?.die ?? null} roll={roll.current} size={52} />
        <View style={{ flex: 1 }}>
          {view.last ? <><T bold>{names[view.last.seat]} rolled {view.last.die}</T>{!!view.last.note && <T muted size={14}>{view.last.note}</T>}</> : <T muted>Roll a six to bring a token out</T>}
          {myTurn && view.phase === 'move' && <T color={C.gold} bold size={14}>Tap a glowing token</T>}
        </View>
        {seat !== null && <Button title="Roll" disabled={!mustRoll} onPress={() => send({ type: 'roll' })} style={{ minWidth: 96 }} />}
      </Row>
    </View>
  );
}
