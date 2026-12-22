import { SPACES, type Group, type Space } from '@boardman/engine';
import { memo } from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { Fade, useUid } from '@/fx';
import { F, SEAT, shade } from '@/theme';

export const HUE: Record<Group, string> = { brown: '#9C5A33', sky: '#5CC8F2', pink: '#E83E9A', orange: '#FF8A1F', red: '#E5282E', yellow: '#FFD51F', green: '#12A150', navy: '#1F4FC4' };
// Board geometry in units: corners are 1.6, the nine spaces between them 1.0.
export const K = 1.6, SIZE = 2 * K + 9;
export function box(i: number): { x: number; y: number; w: number; h: number; side: number } {
  const side = Math.floor(i / 10), k = i % 10;
  const along = k === 0 ? 0 : K + (k - 1);
  const len = k === 0 ? K : 1;
  if (side === 0) return { x: SIZE - along - len, y: SIZE - K, w: len, h: K, side };
  if (side === 1) return { x: 0, y: SIZE - along - len, w: K, h: len, side };
  if (side === 2) return { x: along, y: 0, w: len, h: K, side };
  return { x: SIZE - K, y: along, w: K, h: len, side };
}
/** Every space is drawn upright with its colour band on top, then turned to face the edge it sits on. */
function turn(i: number) {
  const b = box(i);
  return b.side === 0 ? `translate(${b.x} ${b.y})` : b.side === 1 ? `translate(${K} ${b.y}) rotate(90)` : b.side === 2 ? `translate(${b.x + b.w} ${K}) rotate(180)` : `translate(${b.x} ${b.y + b.h}) rotate(-90)`;
}
const INK = '#1D2B24', CREAM = '#FFFDF3', EDGE = '#24352C';
const Label = ({ x = 0.5, y, s = 0.19, t, bold = true, fill = INK }: { x?: number; y: number; s?: number; t: string; bold?: boolean; fill?: string }) => <SvgText x={x} y={y} fontSize={s} fontFamily={bold ? F.bold : F.medium} fontWeight={bold ? '700' : '500'} textAnchor="middle" fill={fill}>{t}</SvgText>;
const Lines = ({ name, y }: { name: string; y: number }) => <>{name.toUpperCase().split(' ').map((w, k) => <Label key={k} y={y + k * 0.19} s={w.length > 7 ? 0.155 : 0.175} t={w} />)}</>;

const Train = () => <G><Rect x={0.22} y={0.66} width={0.56} height={0.44} rx={0.1} fill="#2B3A67" /><Rect x={0.28} y={0.72} width={0.18} height={0.15} rx={0.03} fill="#BDE8FF" /><Rect x={0.54} y={0.72} width={0.18} height={0.15} rx={0.03} fill="#BDE8FF" /><Rect x={0.22} y={0.93} width={0.56} height={0.05} fill="#FFC53D" /><Circle cx={0.34} cy={1.04} r={0.035} fill="#FFF3B0" /><Circle cx={0.66} cy={1.04} r={0.035} fill="#FFF3B0" /><Path d="M.3 1.120L.2 1.240M.7 1.120l.1.120M.24 1.190h.52" stroke={INK} strokeWidth={0.04} /></G>;
const Bulb = () => <G><Path d="M.5.62a.2.2 0 0 1 .11.37v.1H.39v-.1A.2.2 0 0 1 .5.620z" fill="#FFD02E" stroke="#B37B00" strokeWidth={0.03} /><Rect x={0.41} y={1.1} width={0.18} height={0.1} rx={0.03} fill="#7D8A83" /><Path d="M.5.500v.06M.2.800h.06M.740.800h.06M.28.590l.05.050M.72.590l-.05.050" stroke="#E09A00" strokeWidth={0.035} /></G>;
const Tap = () => <Path d="M.5.620c.14.2.21.3.21.42a.21.21 0 0 1-.42 0c0-.12.07-.22.21-.42z" fill="#1E9BE0" stroke="#0C5F94" strokeWidth={0.03} />;
const Purse = () => <G><Path d="M.38.700h.24l.050.120c.1.080.14.180.14.280 0 .12-.1.180-.31.180s-.31-.06-.31-.18c0-.1.04-.2.14-.28z" fill="#1E88D2" stroke="#0E4F80" strokeWidth={0.03} /><Path d="M.36.820h.28" stroke="#FFC53D" strokeWidth={0.05} /><Circle cx={0.5} cy={1.04} r={0.09} fill="#FFC53D" /></G>;

function Face({ sp, uid }: { sp: Space; uid: string }) {
  switch (sp.kind) {
    case 'street': return <><Rect width={1} height={0.38} fill={`url(#${sp.group}${uid})`} stroke={EDGE} strokeWidth={0.03} /><Lines name={sp.name} y={0.64} /><Label y={1.36} s={0.21} t={String(sp.price)} bold={false} /></>;
    case 'station': return <><Lines name={sp.name} y={0.26} /><Train /><Label y={1.42} s={0.19} t={String(sp.price)} bold={false} /></>;
    case 'utility': return <><Lines name={sp.name} y={0.24} />{sp.name.startsWith('Power') ? <Bulb /> : <Tap />}<Label y={1.42} s={0.19} t={String(sp.price)} bold={false} /></>;
    case 'tax': return <><Lines name={sp.name} y={0.3} /><Path d="M.5.6l.24.27-.24.27-.24-.270z" fill="#6D3FC0" /><Label y={0.94} s={0.2} t="%" fill="#fff" /><Label y={1.42} s={0.17} t={`PAY ${sp.amount}`} /></>;
    case 'fortune': return <><Label y={0.3} s={0.175} t="FORTUNE" /><SvgText x={0.5} y={1.24} fontSize={1.02} fontFamily={F.bold} fontWeight="700" textAnchor="middle" fill="#FF7A1A" stroke="#A63C00" strokeWidth={0.03}>?</SvgText></>;
    case 'community': return <><Label y={0.27} s={0.14} t="COMMUNITY" /><Label y={0.46} s={0.17} t="PURSE" /><Purse /></>;
    case 'go': return <><Rect width={K} height={K} fill="#FFE9D6" /><SvgText x={0.8} y={0.78} fontSize={0.46} fontFamily={F.bold} fontWeight="700" textAnchor="middle" fill="#E5282E">START</SvgText><Label x={0.8} y={0.32} s={0.16} t="COLLECT 200" /><Path d="M1.400 1.100H.6V.94l-.4.260.4.260V1.300h.8z" fill="#E5282E" stroke="#8E0F14" strokeWidth={0.03} /></>;
    case 'jail': return <><Rect width={K} height={K} fill="#E9EDF0" /><Rect x={0.42} y={0} width={1.180} height={1.180} fill="#FF9A2E" stroke={EDGE} strokeWidth={0.03} /><Rect x={0.68} y={0.26} width={0.66} height={0.66} rx={0.05} fill="#33261A" /><Circle cx={1.01} cy={0.54} r={0.15} fill="#C98E5E" /><Path d="M.8.900c0-.16.1-.21.210-.210s.21.050.210.210z" fill="#E8EDF0" /><Path d="M.8.260v.66M.94.260v.66M1.080.260v.66M1.220.260v.66" stroke="#B9C4CB" strokeWidth={0.045} /><Label x={1.01} y={1.12} s={0.18} t="JAIL" /><Label x={0.8} y={1.46} s={0.17} t="JUST VISITING" /></>;
    case 'parking': return <><Rect width={K} height={K} fill="#CDF3FF" /><Circle cx={1.18} cy={0.42} r={0.2} fill="#FFC53D" /><Path d="M.1 1.240c.4-.25 1-.25 1.400 0v.36H.1z" fill="#F2D08A" /><Path d="M.66 1.200C.7.9.68.750.62.560" stroke="#8A5A2B" strokeWidth={0.1} fill="none" /><Path d="M.62.560C.4.400.24.480.14.660.340.560.500.560.620.560zM.62.560C.6.300.42.220.26.240.440.300.540.420.620.560zM.62.560C.8.280 1 .300 1.120.420.900.400.740.460.620.560zM.62.560c.24-.04.38.080.42.260C.9.680.760.600.620.560z" fill="#12A150" /><Label x={0.8} y={1.5} s={0.18} t="REST STOP" /></>;
    case 'gotojail': return <><Rect width={K} height={K} fill="#DCE6FF" /><Label x={0.8} y={0.34} s={0.2} t="GO TO" /><Circle cx={0.56} cy={0.86} r={0.24} fill="none" stroke="#5C6B7A" strokeWidth={0.09} /><Circle cx={1.04} cy={0.86} r={0.24} fill="none" stroke="#5C6B7A" strokeWidth={0.09} /><Path d="M.72.860h.16" stroke="#2F3A45" strokeWidth={0.1} /><Label x={0.8} y={1.42} s={0.26} t="JAIL" fill="#E5282E" /></>;
  }
}

/** The printed board. Nothing here changes during a game. */
export const BoardArt = memo(function BoardArt({ size }: { size: number }) {
  const uid = useUid();
  const tower = (x: number, w: number, h: number, c: string) => <G key={x}><Rect x={x} y={7.7 - h} width={w} height={h} fill={c} />{Array.from({ length: Math.floor(h / 0.3) - 1 }, (_, r) => Array.from({ length: Math.floor(w / 0.22) }, (_, q) => (r * 3 + q * 5) % 4 ? <Rect key={`${r}-${q}`} x={x + 0.08 + q * 0.21} y={7.85 - h + r * 0.3} width={0.1} height={0.14} fill="#FFE59A" opacity={0.85} /> : null))}</G>;
  const deck = (x: number, y: number, deg: number, c: string, t: string, mark: string) => <G transform={`translate(${x} ${y}) rotate(${deg})`}>{[0.12, 0.06, 0].map((d) => <Rect key={d} x={-0.95 + d} y={-0.6 + d} width={1.9} height={1.2} rx={0.12} fill={d ? shade(c, -0.35) : c} stroke="#fff" strokeWidth={0.05} />)}<SvgText y={0.16} fontSize={0.7} fontFamily={F.bold} fontWeight="700" textAnchor="middle" fill="#fff">{mark}</SvgText><SvgText y={0.46} fontSize={0.21} fontFamily={F.bold} fontWeight="700" textAnchor="middle" fill="#fff">{t}</SvgText></G>;
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${SIZE} ${SIZE}`}>
      <Defs>
        {Object.entries(HUE).map(([g, c]) => <Fade key={g} id={`${g}${uid}`} from={shade(c, 0.25)} to={shade(c, -0.12)} />)}
        <Fade id={`mSky${uid}`} from="#3EC6C0" to="#FFE3A3" /><Fade id={`mSea${uid}`} from="#1697B7" to="#0B5E86" /><LinearGradient id={`mBand${uid}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FF4A3D" /><Stop offset="1" stopColor="#B80F1E" /></LinearGradient>
      </Defs>
      <Rect width={SIZE} height={SIZE} fill={CREAM} />
      <G transform={`translate(${K} ${K})`}>
        <Rect width={9} height={7.8} fill={`url(#mSky${uid})`} /><Circle cx={6.9} cy={6.1} r={1.05} fill="#FFF1B8" /><Circle cx={6.9} cy={6.1} r={0.8} fill="#FFC53D" />
        {[[0.2, 0.7, 1.5, '#0E6A62'], [0.95, 0.5, 2.2, '#0B4F57'], [1.5, 0.9, 1.2, '#14857A'], [2.45, 0.6, 2.7, '#0E5A6B'], [3.1, 0.75, 1.7, '#0B4F57'], [3.9, 0.55, 1.1, '#14857A']].map(([x, w, h, c]) => tower(x as number, w as number, h as number, c as string))}
        <Rect y={7.62} width={9} height={1.38} fill={`url(#mSea${uid})`} /><Path d="M0 8.1q.4-.12.8 0t.8 0 .8 0M5.600 8.500q.4-.12.8 0t.8 0 .8 0M1.200 8.700q.4-.12.8 0t.8 0" stroke="#BFF3FF" strokeOpacity={0.6} strokeWidth={0.05} fill="none" />
        <Path d="M4.400 7.500H9" stroke="#F4F7F8" strokeWidth={0.14} /><Path d="M6.300 8.050L6.550 4.950 6.800 8.050" stroke="#F4F7F8" strokeWidth={0.13} fill="none" /><Path d="M6.550 5.100L4.600 7.450M6.550 5.400L5.200 7.450M6.550 5.700L5.800 7.450M6.550 5.100L8.600 7.450M6.550 5.400L7.950 7.450M6.550 5.700L7.350 7.450" stroke="#F4F7F8" strokeWidth={0.035} />
        {deck(1.55, 1.25, -14, '#FF7A1A', 'FORTUNE', '?')}{deck(7.45, 1.25, 14, '#1E88D2', 'PURSE', '₦')}
        <G transform="translate(4.5 3.55) rotate(-12)"><Rect x={-4.05} y={-0.72} width={8.1} height={1.52} rx={0.2} fill="#000" opacity={0.25} /><Rect x={-4.1} y={-0.82} width={8.2} height={1.52} rx={0.2} fill={`url(#mBand${uid})`} stroke="#fff" strokeWidth={0.09} /><SvgText y={0.35} fontSize={1.12} letterSpacing={0.1} fontFamily={F.bold} fontWeight="700" textAnchor="middle" fill="#fff">BOARDMAN</SvgText></G>
      </G>
      {SPACES.map((sp, i) => { const corner = i % 10 === 0, w = corner ? K : 1, b = box(i); return <G key={i} transform={corner ? `translate(${b.x} ${b.y})` : turn(i)}><Rect width={w} height={K} fill={CREAM} /><Face sp={sp} uid={uid} /><Rect width={w} height={K} fill="none" stroke={EDGE} strokeWidth={0.04} /></G>; })}
      <Rect x={K} y={K} width={9} height={9} fill="none" stroke={EDGE} strokeWidth={0.07} />
    </Svg>
  );
});

const House = ({ x, big }: { x: number; big?: boolean }) => { const c = big ? '#E5282E' : '#12A150', w = big ? 0.5 : 0.2; return <G transform={`translate(${x} .05)`}><Path d={`M0 .13L${w / 2} -.02L${w} .13V.300H0z`} fill={c} stroke="#fff" strokeWidth={0.025} /><Path d={`M${w / 2} -.02L${w} .13V.300H${w / 2}z`} fill={shade(c, -0.35)} /><Rect x={w / 2 - 0.03} y={0.2} width={0.06} height={0.1} fill="#FFF3B0" /></G>; };
/** Owners, buildings and the space in play. */
export function BoardState({ size, deeds, here }: { size: number; deeds: any; here: number }) {
  const h = box(here);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ position: 'absolute' }}>
      <Rect x={h.x + 0.05} y={h.y + 0.05} width={h.w - 0.1} height={h.h - 0.1} rx={0.08} fill="#FFC53D" fillOpacity={0.28} stroke="#FF9F0A" strokeWidth={0.1} />
      {Object.entries<any>(deeds).map(([i, d]) => <G key={i} transform={turn(Number(i))}><Rect x={0.04} y={1.42} width={0.92} height={0.15} rx={0.06} fill={SEAT[d.owner]} stroke="#fff" strokeWidth={0.03} opacity={d.mortgaged ? 0.45 : 1} />
        {d.mortgaged && <Path d="M.1.500l.8.8M.9.500l-.8.800" stroke="#E5282E" strokeWidth={0.07} opacity={0.75} />}
        {d.houses === 5 ? <House x={0.25} big /> : Array.from({ length: d.houses ?? 0 }, (_, k) => <House key={k} x={0.05 + k * 0.23} />)}</G>)}
    </Svg>
  );
}

const PIECES = [
  // Danfo bus, talking drum, crown, canoe
  <G key="b"><Rect x={8} y={9} width={24} height={14} rx={3} fill="#FFC61A" stroke="#7A5600" /><Path d="M8 17h24" stroke="#16211B" strokeWidth={2} /><Rect x={11} y={11} width={5} height={4.500} rx={1} fill="#CDEFFF" /><Rect x={18} y={11} width={5} height={4.500} rx={1} fill="#CDEFFF" /><Rect x={25} y={11} width={5} height={4.500} rx={1} fill="#CDEFFF" /><Circle cx={14} cy={24} r={3} fill="#16211B" /><Circle cx={26} cy={24} r={3} fill="#16211B" /></G>,
  <G key="d"><Path d="M12 5c0 6 5 7 5 11s-5 5-5 11h16c0-6-5-7-5-11s5-5 5-11z" fill="#C46A2B" stroke="#5E2C0B" /><Path d="M13 6l5 10-5 10M20 6v20M27 6l-5 10 5 10" stroke="#FFE1B0" strokeWidth={1} fill="none" /><Ellipse cx={20} cy={5.500} rx={9} ry={2.800} fill="#FFF3DC" stroke="#5E2C0B" /></G>,
  <G key="c"><Path d="M9 26L7 9l7 7 6-11 6 11 7-7-2 17z" fill="#FFC61A" stroke="#7A5600" /><Rect x={9} y={22} width={22} height={5} rx={1.500} fill="#E09A00" stroke="#7A5600" /><Circle cx={20} cy={24.500} r={1.700} fill="#E5282E" /><Circle cx={13} cy={24.500} r={1.300} fill="#2176E8" /><Circle cx={27} cy={24.500} r={1.300} fill="#2176E8" /></G>,
  <G key="k"><Path d="M3 17c8 6 26 6 34 0-1 8-7 11-17 11S4 25 3 17z" fill="#A65A22" stroke="#4E2407" /><Path d="M9 21c7 3 15 3 22 0" stroke="#FFC61A" strokeWidth={1.600} fill="none" /><Path d="M24 4L15 26" stroke="#EAD9BC" strokeWidth={2} /><Ellipse cx={25} cy={4.500} rx={2.600} ry={3.600} fill="#EAD9BC" stroke="#7D6438" /></G>,
];
export const PIECE_NAMES = ['bus', 'drum', 'crown', 'canoe'];
/** A playing piece standing on a base in the player's colour. */
export const Piece = ({ seat, w, jailed }: { seat: number; w: number; jailed?: boolean }) => (
  <Svg width={w} height={w * 1.05} viewBox="0 0 40 42">
    <Ellipse cx={21} cy={36} rx={18} ry={6} fill="#000" opacity={0.35} /><Ellipse cx={20} cy={33.500} rx={17} ry={6.500} fill={shade(SEAT[seat], -0.4)} /><Ellipse cx={20} cy={30.500} rx={17} ry={6.500} fill={SEAT[seat]} stroke="#fff" strokeWidth={1.400} />{PIECES[seat]}
    {jailed && <Path d="M9 3v27M16.500 3v27M24 3v27M31 3v27" stroke="#3B4650" strokeWidth={2} />}
  </Svg>
);
