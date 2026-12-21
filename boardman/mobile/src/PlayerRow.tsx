import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import type { PlayerCard } from './lib/types';
import { Avatar, Row, T } from './ui';

export const PlayerRow = ({ p, sub, children }: { p: PlayerCard; sub?: string; children?: ReactNode }) => (
  <Row style={{ minHeight: 58 }} gap={12}>
    <Pressable accessibilityRole="button" accessibilityLabel={`${p.username}, ${p.online ? 'online' : 'offline'}`} onPress={() => router.push(`/player/${p.userId}`)} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', flex: 1 }}>
      <Avatar id={p.userId} name={p.username} version={p.avatarVersion} online={p.online} />
      <View style={{ flex: 1 }}><T bold lines={1}>{p.username}</T><T muted size={13} lines={1}>{sub ?? p.playerId}</T></View>
    </Pressable>
    {children}
  </Row>
);
