import { Circle, G, Path } from 'react-native-svg';

const BASE = 'M10 38h25v-3.5c0-1.5-1.5-2.5-3-2.5H13c-1.5 0-3 1-3 2.5z';
const BODY: Record<string, string> = {
  p: `${BASE}M15 32c1-5 4.5-7 4.5-11h6c0 4 3.5 6 4.5 11z M22.5 9.5a6 6 0 0 1 3.6 10.8h-7.2A6 6 0 0 1 22.5 9.5z`,
  r: `${BASE}M14 32l1.5-14h14L31 32z M12 9h4.5v3H20V9h5v3h3.5V9H33v7.5l-3 2.5H15l-3-2.5z`,
  n: `${BASE}M14 32c0-7 6-9 6.5-14-2.5.5-4 3-6.5 4.5-1.5.8-3.5-.5-3.5-2.5C11 16 15 11 18 9.5L18.5 6l3.5 3c8 0 11.5 7 10.5 16-.3 3-1 5-1.5 7z`,
  b: `${BASE}M15.5 32c.5-3 2-4 2.5-6h9c.5 2 2 3 2.5 6z M22.5 8c4 3 7 7.5 7 11.5 0 3-1.5 5-3 6h-8c-1.5-1-3-3-3-6C15.5 15.5 18.5 11 22.5 8z`,
  q: `${BASE}M13 32l-4-18 6.5 8L17 10l5.5 11L28 10l1.5 12 6.5-8-4 18z`,
  k: `${BASE}M14 32c-3-4-6-7-6-11 0-4 3.5-6 7-6 3 0 6 1.5 7.5 5 1.5-3.5 4.5-5 7.5-5 3.5 0 7 2 7 6 0 4-3 7-6 11z M21 5h3v3h3v3h-3v5h-3v-5h-3V8h3z`,
};
const DOTS: Record<string, [number, number][]> = { q: [[8.5, 12.5], [17, 8.5], [28, 8.5], [36.5, 12.5]], b: [[22.5, 6.5]], n: [], p: [], r: [], k: [] };

/** Drawn on a 45 x 45 grid. `code` is colour then piece, e.g. "wn". */
export function Piece({ code }: { code: string }) {
  const white = code[0] === 'w', k = code[1];
  const fill = white ? '#FBF7EC' : '#26302A', line = white ? '#2A332D' : '#0D120F';
  return (
    <G>
      <Path d={BODY[k]} fill={fill} stroke={line} strokeWidth={1.5} strokeLinejoin="round" />
      {DOTS[k].map(([x, y]) => <Circle key={x} cx={x} cy={y} r={2.2} fill={fill} stroke={line} strokeWidth={1.3} />)}
      {k === 'n' && <Circle cx={18.5} cy={14.5} r={1.2} fill={line === '#0D120F' ? '#E9E4D6' : line} />}
      {!white && k !== 'n' && <Path d="M14 35h17" stroke="#8FA097" strokeWidth={1.1} />}
    </G>
  );
}
