import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { C, SEAT, shade } from './theme';

/** Players who ask their device for less motion get instant changes instead. */
export const motion = { reduced: false };
void AccessibilityInfo.isReduceMotionEnabled().then((on) => { motion.reduced = on; }).catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => { motion.reduced = on; });
export const native = Platform.OS !== 'web';
export const ease = Easing.inOut(Easing.quad);

/**
 * Gradient names must be unique across the whole page: browsers use the first match,
 * and one that sits in a hidden screen paints nothing.
 */
export const useUid = () => useId().replace(/[^a-zA-Z0-9]/g, '');
/** Top-to-bottom gradient definition. */
export const Fade = ({ id, from, to, flat }: { id: string; from: string; to: string; flat?: boolean }) => (
  <LinearGradient id={id} x1="0" y1="0" x2={flat ? '1' : '0'} y2={flat ? '0' : '1'}><Stop offset="0" stopColor={from} /><Stop offset="1" stopColor={to} /></LinearGradient>
);
/** Wooden panel used for frames, racks and carved boards. */
export function Wood({ w, h, tone = '#8A4F24', r = 10, style }: { w: number; h: number; tone?: string; r?: number; style?: StyleProp<ViewStyle> }) {
  const id = `wood${useUid()}`;
  const grain = useMemo(() => Array.from({ length: Math.ceil(h / 9) }, (_, i) => { const y = i * 9 + (i % 3) * 2, d = 3 + (i % 4); return `M0 ${y}C${w * 0.3} ${y + d} ${w * 0.6} ${y - d} ${w} ${y + (i % 2 ? d : -d) / 2}`; }).join(''), [w, h]);
  return (
    <Svg width={w} height={h} style={[{ position: 'absolute', left: 0, top: 0 }, style]}>
      <Defs><Fade id={id} from={shade(tone, 0.16)} to={shade(tone, -0.24)} /></Defs>
      <Rect width={w} height={h} rx={r} fill={`url(#${id})`} /><Path d={grain} stroke={shade(tone, -0.4)} strokeOpacity={0.28} strokeWidth={1.1} fill="none" />
      <Rect x={1} y={1} width={w - 2} height={h - 2} rx={r - 1} fill="none" stroke={shade(tone, 0.4)} strokeOpacity={0.45} strokeWidth={1.5} />
    </Svg>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[2, 2]], 2: [[1, 1], [3, 3]], 3: [[1, 1], [2, 2], [3, 3]], 4: [[1, 1], [3, 1], [1, 3], [3, 3]], 5: [[1, 1], [3, 1], [2, 2], [1, 3], [3, 3]], 6: [[1, 1], [3, 1], [1, 2], [3, 2], [1, 3], [3, 3]],
};
/** A die that tumbles whenever `roll` changes, then settles on the number the server rolled. */
export function Dice({ n, size = 54, roll = 0 }: { n: number | null; size?: number; roll?: number }) {
  const uid = useUid();
  const [face, setFace] = useState(n);
  const spin = useRef(new Animated.Value(1)).current, seen = useRef(roll);
  useEffect(() => {
    if (roll === seen.current || !n || motion.reduced) { seen.current = roll; setFace(n); return; }
    seen.current = roll;
    const flick = setInterval(() => setFace((f) => ((f ?? 1) % 6) + 1), 65);
    const land = setTimeout(() => { clearInterval(flick); setFace(n); }, 480);
    spin.setValue(0);
    Animated.timing(spin, { toValue: 1, duration: 640, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
    return () => { clearInterval(flick); clearTimeout(land); };
  }, [roll, n, spin]);
  return (
    <Animated.View accessible accessibilityLabel={n ? `Die shows ${n}` : 'Die not rolled'} style={{ width: size, height: size * 1.08, opacity: n ? 1 : 0.55, transform: [
      { translateY: spin.interpolate({ inputRange: [0, 0.3, 0.62, 0.8, 1], outputRange: [0, -size * 0.55, 0, -size * 0.12, 0] }) }, { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['-540deg', '0deg'] }) }] }}>
      <Svg width={size} height={size * 1.08} viewBox="0 0 48 52">
        <Defs><Fade id={`die${uid}`} from="#FFFFFF" to="#EDE3CB" /><RadialGradient id={`pip${uid}`} cx="50%" cy="35%" r="65%"><Stop offset="0" stopColor="#000" /><Stop offset="1" stopColor="#4A4038" /></RadialGradient></Defs>
        <Rect x={1} y={6} width={46} height={45} rx={10} fill="#A8987A" /><Rect x={1} y={1} width={46} height={46} rx={10} fill={`url(#die${uid})`} stroke="#D8CCB0" strokeWidth={0.8} /><Rect x={4} y={3.500} width={40} height={14} rx={7} fill="#fff" opacity={0.7} />
        {!!face && PIPS[face].map(([x, y]) => <Circle key={`${x}${y}`} cx={x * 11 + 2} cy={y * 11 + 2} r={face === 1 ? 6 : 4.4} fill={face === 1 ? '#D62839' : `url(#pip${uid})`} />)}
      </Svg>
    </Animated.View>
  );
}

/** Plays once when mounted: the child drops onto the table. Give it a new key to play it again. */
export function Drop({ children, from = -40, tilt = 0, delay = 0, style }: { children: ReactNode; from?: number; tilt?: number; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(motion.reduced ? 1 : 0)).current;
  useEffect(() => { Animated.timing(v, { toValue: 1, duration: 300, delay, easing: Easing.out(Easing.back(1.3)), useNativeDriver: native }).start(); }, [v, delay]);
  return <Animated.View style={[{ opacity: v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: [`${tilt - 14}deg`, `${tilt}deg`] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [1.18, 1] }) }] }, style]}>{children}</Animated.View>;
}

/**
 * Walks a playing piece through `path` one hop at a time when `at` changes.
 * `path(from, to)` lists the stops, ending at `to`; one stop means a straight glide.
 */
export function Walker<P>({ at, spot, path, wait = 0, style, children }: { at: P; spot: (p: P) => { x: number; y: number }; path: (from: P, to: P) => P[]; wait?: number; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const pos = useRef(new Animated.ValueXY(spot(at))).current, hop = useRef(new Animated.Value(0)).current, was = useRef(at);
  useEffect(() => {
    if (was.current === at) return;
    const stops = path(was.current, at), ms = stops.length > 1 ? 125 : 420;
    was.current = at;
    if (motion.reduced) { pos.setValue(spot(at)); return; }
    const run = Animated.sequence([Animated.delay(wait), ...stops.map((p) => Animated.parallel([
      Animated.timing(pos, { toValue: spot(p), duration: ms, easing: ease, useNativeDriver: native }),
      Animated.sequence([1, 0].map((toValue) => Animated.timing(hop, { toValue, duration: ms / 2, easing: ease, useNativeDriver: native }))),
    ]))]);
    run.start();
    return () => { run.stop(); hop.setValue(0); };
  }, [at]);
  return <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, top: 0 }, style, { transform: [{ translateX: pos.x }, { translateY: pos.y }, { translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -9] }) }] }]}>{children}</Animated.View>;
}

/** The Boardcoin itself, struck in gold. It sways gently unless `still`. */
export function BoardcoinArt({ size = 120, still }: { size?: number; still?: boolean }) {
  const uid = useUid();
  const v = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    if (still || motion.reduced) return;
    const go = Animated.loop(Animated.sequence([1, 0].map((toValue) => Animated.timing(v, { toValue, duration: 2100, easing: Easing.inOut(Easing.sin), useNativeDriver: native }))));
    go.start();
    return () => go.stop();
  }, [still, v]);
  const reeds = useMemo(() => Array.from({ length: 60 }, (_, i) => { const a = (i * Math.PI) / 30; return `M${50 + 45 * Math.cos(a)} ${50 + 45 * Math.sin(a)}L${50 + 48.500 * Math.cos(a)} ${50 + 48.500 * Math.sin(a)}`; }).join(''), []);
  return (
    <Animated.View style={{ width: size, height: size * 1.05, transform: [{ perspective: 700 }, { rotateY: v.interpolate({ inputRange: [0, 1], outputRange: ['-32deg', '32deg'] }) }, { translateY: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -size * 0.03, 0] }) }] }}>
      <Svg width={size} height={size * 1.05} viewBox="0 0 100 105">
        <Defs><LinearGradient id={`rim${uid}`} x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#FFF1B8" /><Stop offset="0.45" stopColor="#FFB81C" /><Stop offset="1" stopColor="#A35F00" /></LinearGradient><RadialGradient id={`face${uid}`} cx="35%" cy="28%" r="80%"><Stop offset="0" stopColor="#FFE998" /><Stop offset="0.55" stopColor="#FFC22E" /><Stop offset="1" stopColor="#D98A06" /></RadialGradient></Defs>
        <Circle cx={50} cy={55} r={49} fill="#8A5000" /><Circle cx={50} cy={50} r={49} fill={`url(#rim${uid})`} /><Path d={reeds} stroke="#A86A08" strokeWidth={1.2} /><Circle cx={50} cy={50} r={41} fill={`url(#face${uid})`} stroke="#B87708" strokeWidth={1.4} />
        <Path d="M23 50h27V23H33a10 10 0 0 0-10 10zM50 50h27v17a10 10 0 0 1-10 10H50z" fill="#B87708" opacity={0.2} />
        <Path d="M36 30h17c9 0 14 4.200 14 10.500 0 4.700-2.500 8-7 9.400 6 1.200 9.500 5 9.500 10.400C69.500 67 63.500 71 53 71H36zM46 38v9h6c3.500 0 5.500-1.600 5.500-4.600S55.500 38 52 38zm0 16v9h7c4 0 6.200-1.500 6.200-4.500S57 54 53 54z" fill="#FFF3C4" transform="translate(-.6 -1)" /><Path d="M36 30h17c9 0 14 4.200 14 10.500 0 4.700-2.500 8-7 9.400 6 1.200 9.500 5 9.500 10.400C69.500 67 63.500 71 53 71H36zM46 38v9h6c3.500 0 5.500-1.600 5.500-4.600S55.500 38 52 38zm0 16v9h7c4 0 6.200-1.500 6.200-4.500S57 54 53 54z" fill="#8A5000" />
      </Svg>
    </Animated.View>
  );
}

/** A short burst of confetti over the winner's screen. */
export function Confetti({ width, height }: { width: number; height: number }) {
  const v = useRef(new Animated.Value(0)).current;
  const bits = useMemo(() => Array.from({ length: 44 }, (_, i) => ({ x: Math.random() * width, d: Math.random() * 0.35, drift: (Math.random() - 0.5) * 120, turn: 360 + Math.random() * 900, c: [...SEAT, C.gold, C.ivory][i % 6], w: 6 + Math.random() * 6 })), [width]);
  useEffect(() => { if (!motion.reduced) Animated.timing(v, { toValue: 1, duration: 3200, easing: Easing.linear, useNativeDriver: native }).start(); }, [v]);
  if (motion.reduced) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'hidden' }}>{bits.map((b, i) => <Animated.View key={i} style={{ position: 'absolute', left: b.x, top: -20, width: b.w, height: b.w * 1.6, borderRadius: 2, backgroundColor: b.c, transform: [
    { translateY: v.interpolate({ inputRange: [b.d, 1], outputRange: [0, height + 60], extrapolate: 'clamp' }) }, { translateX: v.interpolate({ inputRange: [b.d, 1], outputRange: [0, b.drift], extrapolate: 'clamp' }) }, { rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${b.turn}deg`] }) }] }} />)}</View>;
}
