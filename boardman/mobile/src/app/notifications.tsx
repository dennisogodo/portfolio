import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { send } from '@/lib/api';
import { useApp, useFetch } from '@/lib/live';
import { C } from '@/theme';
import { Card, Empty, Loading, Screen, T } from '@/ui';
import { when } from '@/lib/format';

export default function Notifications() {
  const { refresh, listen } = useApp();
  const { data, error, reload } = useFetch<{ id: number; kind: string; title: string; body: string; data: any; readAt: string | null; at: string }[]>('/notifications');
  useEffect(() => { if (data?.some((n) => !n.readAt)) void send('/notifications/read').then(refresh, () => {}); }, [data, refresh]);
  useEffect(() => listen((m) => { if (m.t === 'notification') void reload(); }), [listen, reload]);
  const go = (n: any) => { if (n.data?.room) router.push(`/room/${n.data.room}`); else if (n.data?.user) router.push(`/player/${n.data.user}`); else if (n.data?.reference) router.push(`/payment?reference=${n.data.reference}`); };
  return (
    <Screen title="Notifications" back onRefresh={reload}>
      {!data ? <Loading error={error} onRetry={reload} /> : !data.length ? <Empty title="Nothing yet" text="Invitations, results and friend requests show up here." /> : <Card style={{ gap: 0 }}>{data.map((n, i) => (
        <Pressable key={n.id} accessibilityRole="button" onPress={() => go(n)} style={{ paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderColor: C.line, flexDirection: 'row', gap: 10 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, marginTop: 7, backgroundColor: n.readAt ? 'transparent' : C.gold }} /><View style={{ flex: 1 }}><T bold>{n.title}</T>{!!n.body && <T size={14}>{n.body}</T>}<T muted size={13}>{when(n.at)}</T></View>
        </Pressable>))}</Card>}
    </Screen>
  );
}
