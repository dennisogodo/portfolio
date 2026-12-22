import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { avatarUrl } from './lib/api';
import { C, coins, F, R } from './theme';

type TProps = { children: ReactNode; style?: StyleProp<TextStyle>; muted?: boolean; bold?: boolean; size?: number; color?: string; center?: boolean; lines?: number };
export const T = ({ children, style, muted, bold, size = 15, color, center, lines }: TProps) => (
  <Text numberOfLines={lines} style={[{ fontFamily: bold ? F.bold : F.body, fontSize: size, lineHeight: Math.round(size * 1.4), color: color ?? (muted ? C.muted : C.text) }, center && { textAlign: 'center' }, style]}>{children}</Text>
);
export const H = ({ children, size = 26, style, lines }: { children: ReactNode; size?: number; style?: StyleProp<TextStyle>; lines?: number }) => (
  <Text accessibilityRole="header" numberOfLines={lines} style={[{ fontFamily: F.display, fontSize: size, lineHeight: Math.round(size * 1.22), color: C.text }, style]}>{children}</Text>
);

export function Screen({ children, title, back, right, onRefresh, busy, scroll = true, pad = true }: {
  children: ReactNode; title?: string; back?: boolean; right?: ReactNode; onRefresh?: () => void; busy?: boolean; scroll?: boolean; pad?: boolean;
}) {
  const inset = useSafeAreaInsets();
  const body = <View style={[{ gap: 18, width: '100%', maxWidth: 640, alignSelf: 'center', flexGrow: 1 }, pad && { padding: 18 }]}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: inset.top }}>
      {(title || back) && (
        <View style={[s.bar, back && { paddingLeft: 10 }]}>
          {back && <IconButton icon="back" label="Go back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
          <H size={22} style={{ flex: 1 }} lines={1}>{title ?? ''}</H>
          {right}
        </View>
      )}
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingBottom: back ? inset.bottom + 16 : 24 }}
          refreshControl={onRefresh && Platform.OS !== 'web' ? <RefreshControl refreshing={!!busy} onRefresh={onRefresh} tintColor={C.gold} /> : undefined}>{body}</ScrollView>
      ) : body}
    </View>
  );
}

type Kind = 'gold' | 'green' | 'quiet' | 'danger';
export function Button({ title, onPress, kind = 'gold', disabled, busy, small, style, icon }: {
  title: string; onPress: () => unknown; kind?: Kind; disabled?: boolean; busy?: boolean; small?: boolean; style?: StyleProp<ViewStyle>; icon?: IconName;
}) {
  const [working, setWorking] = useState(false);
  const off = disabled || busy || working;
  const bg = { gold: C.gold, green: C.greenLift, quiet: C.raised, danger: C.error }[kind];
  const fg = kind === 'gold' ? C.ink : kind === 'danger' ? '#fff' : C.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ disabled: !!off, busy: !!(busy || working) }} disabled={off}
      onPress={async () => { const r = onPress(); if (r instanceof Promise) { setWorking(true); try { await r; } finally { setWorking(false); } } }}
      style={({ pressed }) => [s.btn, { backgroundColor: bg, minHeight: small ? 40 : 50, paddingHorizontal: small ? 14 : 20, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }, style]}>
      {busy || working ? <ActivityIndicator color={fg} /> : <>
        {icon && <Icon name={icon} color={fg} size={small ? 16 : 19} />}
        <Text numberOfLines={1} style={{ fontFamily: F.bold, fontSize: small ? 14 : 16, color: fg }}>{title}</Text>
      </>}
    </Pressable>
  );
}
export const Card = ({ children, style, onPress, label }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; label?: string }) =>
  onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.card, pressed && { backgroundColor: C.raised }, style]}>{children}</Pressable>
    : <View style={[s.card, style]}>{children}</View>;
export const Row = ({ children, style, gap = 10 }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) => <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;

export function Section({ title, action, onAction, children }: { title: string; action?: string; onAction?: () => void; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <H size={19}>{title}</H>
        {action && <Pressable accessibilityRole="button" hitSlop={12} onPress={onAction}><T bold size={14} color={C.gold}>{action}</T></Pressable>}
      </Row>
      {children}
    </View>
  );
}
export function Field({ label, error, hint, ...p }: TextInputProps & { label: string; error?: string | null; hint?: string }) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T size={14} bold>{label}</T>
      <TextInput accessibilityLabel={label} placeholderTextColor="#7F8C83" {...p} onFocus={(e) => { setFocus(true); p.onFocus?.(e); }} onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
        style={[s.input, focus && { borderColor: C.gold }, !!error && { borderColor: C.error }, p.style]} />
      {(error || hint) && <T size={13} color={error ? C.errorText : C.muted}>{error ?? hint}</T>}
    </View>
  );
}
export function Choice<V extends string | number>({ options, value, onChange, scroll }: { options: { value: V; label: string }[]; value: V; onChange: (v: V) => void; scroll?: boolean }) {
  const items = options.map((o) => {
    const on = o.value === value;
    return (
      <Pressable key={String(o.value)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={o.label} onPress={() => onChange(o.value)}
        style={[s.choice, !scroll && { flex: 1 }, on && { backgroundColor: C.greenLift, borderColor: C.gold }]}>
        <Text numberOfLines={1} style={{ fontFamily: F.medium, fontSize: 14, color: on ? C.ivory : C.muted }}>{o.label}</Text>
      </Pressable>
    );
  });
  return scroll ? <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18, flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }}>{items}</ScrollView> : <Row gap={8}>{items}</Row>;
}
export function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 48 }}>
      <View style={{ flex: 1 }}><T bold>{label}</T>{hint && <T size={13} muted>{hint}</T>}</View>
      <View style={{ width: 48, height: 28, borderRadius: 14, padding: 3, backgroundColor: value ? C.success : C.line, alignItems: value ? 'flex-end' : 'flex-start' }}><View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: C.ivory }} /></View>
    </Pressable>
  );
}
export function Avatar({ id, name, version, size = 42, online, ring }: { id: string; name: string; version: number; size?: number; online?: boolean; ring?: string }) {
  const uri = avatarUrl(id, version);
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: C.greenLift, alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 2.5 : 0, borderColor: ring }}>
        {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Text style={{ fontFamily: F.display, fontSize: size * 0.44, color: C.ivory }}>{name[0]?.toUpperCase()}</Text>}
      </View>
      {online !== undefined && <View accessibilityLabel={online ? 'Online' : 'Offline'} style={{ position: 'absolute', right: 0, bottom: 0, width: size * 0.28, height: size * 0.28, borderRadius: size, backgroundColor: online ? C.success : '#6B776F', borderWidth: 2, borderColor: C.surface }} />}
    </View>
  );
}
export const Coins = ({ n, size = 15, color = C.gold }: { n: number; size?: number; color?: string }) => (
  <Row gap={5}>
    <Svg width={size * 1.1} height={size * 1.1} viewBox="0 0 20 20"><Circle cx={10} cy={10} r={9.2} fill={C.gold} /><Circle cx={10} cy={10} r={6.6} fill="none" stroke={C.goldDeep} strokeWidth={1.2} /><Path d="M8 6.2h2.6a1.9 1.9 0 0 1 .5 3.7 2 2 0 0 1-.4 3.9H8z" fill={C.goldDeep} /></Svg>
    <Text style={{ fontFamily: F.bold, fontSize: size, color, fontVariant: ['tabular-nums'] }}>{coins(n)}</Text>
  </Row>
);
export const Pill = ({ text, color = C.muted }: { text: string; color?: string }) => <View style={{ borderWidth: 1, borderColor: color, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 2 }}><T size={12} bold color={color}>{text}</T></View>;
export const Empty = ({ title, text, action, onAction }: { title: string; text?: string; action?: string; onAction?: () => unknown }) => (
  <View style={{ paddingVertical: 24, paddingHorizontal: 16, gap: 8, alignItems: 'center', borderWidth: 1, borderColor: C.line, borderStyle: 'dashed', borderRadius: R.lg }}>
    <T bold center>{title}</T>{text && <T muted center size={14}>{text}</T>}{action && <Button small kind="green" title={action} onPress={onAction!} style={{ marginTop: 6 }} />}
  </View>
);
export const Loading = ({ error, onRetry }: { error?: string | null; onRetry?: () => void }) =>
  error ? <Empty title={error} action={onRetry && 'Try again'} onAction={onRetry} /> : <ActivityIndicator color={C.gold} style={{ padding: 30 }} />;

export function Sheet({ open, onClose, title, children, over }: { open: boolean; onClose: () => void; title: string; children: ReactNode; over?: ReactNode }) {
  const inset = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" style={{ flex: 1, backgroundColor: 'rgba(5,9,7,0.6)' }} onPress={onClose} />
      <View style={{ backgroundColor: C.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '82%', width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        <Row style={{ paddingLeft: 20, paddingRight: 8, paddingTop: 10 }}><H size={21} style={{ flex: 1 }}>{title}</H><IconButton icon="close" label="Close" onPress={onClose} /></Row>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingTop: 10, gap: 14, paddingBottom: inset.bottom + 20 }}>{children}</ScrollView>
      </View>
      {over}
    </Modal>
  );
}

const ICONS = {
  home: 'M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z', games: 'M5 5h14v14H5zM9 9h.01M15 9h.01M12 12h.01M9 15h.01M15 15h.01', rooms: 'M4 20V6l8-2v16M12 7h7v13M4 20h17M9 12v1',
  wallet: 'M4 8a2 2 0 0 1 2-2h12v3M4 8v9a2 2 0 0 0 2 2h14V9H5M16 14h.01', profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0', back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6 6 18',
  bell: 'M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15zM10 21h4', people: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 19a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 13.5a6.5 6.5 0 0 1 3.5 5.5', pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  share: 'M12 15V4M8 7.5 12 4l4 3.5M6 11v8h12v-8', chat: 'M4 5h16v11H10l-4 4v-4H4z', book: 'M5 4h13v16H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h11', flag: 'M6 21V4h12l-3 4 3 4H6', plus: 'M12 5v14M5 12h14', sound: 'M4 10v4h4l5 4V6l-5 4zM16.5 9a4 4 0 0 1 0 6', check: 'M5 12.5 10 17 19 7',
} as const;
export type IconName = keyof typeof ICONS;
export const Icon = ({ name, size = 22, color = C.text }: { name: IconName; size?: number; color?: string }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24"><Path d={ICONS[name]} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></Svg>
);
export const IconButton = ({ icon, label, onPress, badge, color }: { icon: IconName; label: string; onPress: () => void; badge?: number; color?: string }) => (
  <Pressable accessibilityRole="button" accessibilityLabel={badge ? `${label}, ${badge} new` : label} onPress={onPress} style={({ pressed }) => [{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 }, pressed && { backgroundColor: C.raised }]}>
    <Icon name={icon} color={color} />
    {!!badge && <View style={{ position: 'absolute', top: 5, right: 4, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}><T size={11} bold color={C.ink}>{badge > 99 ? '99+' : badge}</T></View>}
  </Pressable>
);

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 18, paddingRight: 10, minHeight: 54, width: '100%', maxWidth: 640, alignSelf: 'center' },
  btn: { flexDirection: 'row', gap: 8, borderRadius: R.md, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: C.surface, borderRadius: R.lg, padding: 14, gap: 10 },
  input: { backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.md, minHeight: 50, paddingHorizontal: 14, color: C.text, fontFamily: F.body, fontSize: 16 },
  choice: { minHeight: 42, paddingHorizontal: 14, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
});
