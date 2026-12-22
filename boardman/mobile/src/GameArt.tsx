import type { GameId } from '@boardman/engine';
import Svg, { Circle, Ellipse, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { Piece } from './boards/ChessPiece';
import { C, SEAT } from './theme';

/** Flat artwork drawn from the real boards, so each game is recognisable at a glance. */
export function GameArt({ game, size = 120 }: { game: GameId; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      {game === 'chess' && <>
        <Rect width={120} height={120} fill="#B06A35" />
        {Array.from({ length: 16 }, (_, i) => (i + (i >> 2)) % 2 ? null : <Rect key={i} x={(i % 4) * 30} y={(i >> 2) * 30} width={30} height={30} fill="#F7DFB4" />)}
        <G transform="translate(8 26) scale(1.55)"><Piece code="wn" /></G><G transform="translate(48 14) scale(1.5)"><Piece code="bk" /></G>
      </>}
      {game === 'ludo' && <>
        <Rect width={120} height={120} fill={C.ivory} />
        {([[0, 0, 0], [72, 0, 1], [72, 72, 2], [0, 72, 3]] as const).map(([x, y, c]) => <G key={c}><Rect x={x} y={y} width={48} height={48} fill={SEAT[c]} /><Rect x={x + 9} y={y + 9} width={30} height={30} rx={6} fill={C.ivory} /><Circle cx={x + 24} cy={y + 24} r={8} fill={SEAT[c]} /></G>)}
        {[48, 72].map((x) => <Path key={x} d={`M${x} 0V120M0 ${x}H120`} stroke="#8E8A7E" strokeWidth={1} />)}
        <Path d="M60 60 48 48V72z" fill={SEAT[0]} /><Path d="M60 60 48 48H72z" fill={SEAT[1]} /><Path d="M60 60 72 48V72z" fill={SEAT[2]} /><Path d="M60 60 48 72H72z" fill={SEAT[3]} />
      </>}
      {game === 'whot' && <>
        <Rect width={120} height={120} fill="#A3132B" />
        {([[-14, 22, 'c'], [4, 0, 't'], [20, 26, 's']] as const).map(([r, x, k], i) => (
          <G key={k} transform={`translate(${22 + i * 17} ${28 - (i === 1 ? 6 : 0)}) rotate(${r} 22 34)`}><Rect width={46} height={68} rx={6} fill={C.ivory} stroke="#C9BFA9" />
            {k === 'c' && <Circle cx={23} cy={34} r={12} fill="#A3132B" />}{k === 't' && <Path d="M23 21 36 45H10z" fill="#A3132B" />}{k === 's' && <Path d="M23 19l4.3 9.6 10.4 1-7.9 6.9 2.3 10.2L23 41.3l-9.1 5.4 2.3-10.2-7.9-6.9 10.4-1z" fill="#A3132B" />}</G>))}
      </>}
      {game === 'scrabble' && <>
        <Rect width={120} height={120} fill="#0F8F6B" />
        {([['B', 8, 40, 3], ['O', 44, 40, 1], ['A', 80, 40, 1], ['R', 44, 4, 1], ['D', 44, 76, 2]] as const).map(([l, x, y, v]) => <G key={l}><Rect x={x} y={y} width={33} height={33} rx={5} fill="#F7DCA6" stroke="#B9975A" /><SvgText x={x + 15} y={y + 24} fontSize={21} fontWeight="700" textAnchor="middle" fill={C.ink}>{l}</SvgText><SvgText x={x + 28} y={y + 29} fontSize={8} textAnchor="middle" fill={C.ink}>{v}</SvgText></G>)}
      </>}
      {game === 'monopoly' && <>
        <Rect width={120} height={120} fill="#7FDCD0" />
        <Rect x={0} y={84} width={120} height={36} fill={C.ivory} />
        {['#9C5A33', '#5CC8F2', '#E83E9A', '#FF8A1F'].map((c, i) => <G key={c}><Rect x={i * 30} y={84} width={30} height={36} fill="none" stroke="#5B6B60" /><Rect x={i * 30} y={84} width={30} height={9} fill={c} stroke="#5B6B60" /></G>)}
        <Path d="M24 74V46l16-14 16 14v28z" fill="#12A150" /><Rect x={36} y={56} width={9} height={18} fill={C.ivory} /><Path d="M66 74V26h30v48z" fill={SEAT[0]} />{[34, 46, 58].map((y) => <G key={y}><Rect x={72} y={y} width={7} height={7} fill={C.ivory} /><Rect x={84} y={y} width={7} height={7} fill={C.ivory} /></G>)}
      </>}
      {game === 'ayo' && <>
        <Rect width={120} height={120} fill="#F0B35E" /><Rect x={8} y={24} width={104} height={72} rx={22} fill="#A85A22" />
        {[0, 1, 2, 3, 4, 5].map((i) => { const x = 28 + (i % 3) * 32, y = i < 3 ? 44 : 76; return <G key={i}><Ellipse cx={x} cy={y} rx={13} ry={12} fill="#4A230A" />{[[-4, -3], [4, -2], [0, 4], [6, 5]].slice(0, 2 + (i % 3)).map(([a, b], k) => <Circle key={k} cx={x + a} cy={y + b} r={3.4} fill="#D9D3BE" />)}</G>; })}
      </>}
    </Svg>
  );
}
