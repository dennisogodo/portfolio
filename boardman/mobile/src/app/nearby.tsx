import * as Location from 'expo-location';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { api, get, send } from '@/lib/api';
import { useApp } from '@/lib/live';
import type { PlayerCard } from '@/lib/types';
import { PlayerRow } from '@/PlayerRow';
import { Button, Card, Choice, Empty, H, Loading, Screen, T } from '@/ui';

export default function Nearby() {
  const { me, refresh, toast } = useApp();
  const [radius, setRadius] = useState(25);
  const [list, setList] = useState<PlayerCard[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const on = !!me?.nearbyVisible;
  const locate = useCallback(async () => {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) throw new Error('Allow location access in your device settings to see players nearby');
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
    // Rounded here as well, so the exact position never leaves the phone.
    const round = (n: number) => Math.round(n * 100) / 100;
    await send('/nearby/location', { lat: round(pos.coords.latitude), lng: round(pos.coords.longitude) });
  }, []);
  const load = useCallback(async () => { try { setList(await get(`/nearby?radius=${radius}`)); setProblem(null); } catch (e) { setProblem((e as Error).message); } }, [radius]);
  useEffect(() => { if (on) void locate().then(load, (e) => { setProblem(e.message); }); }, [on, locate]);
  useEffect(() => { if (on) void load(); }, [on, load]);
  const enable = async () => { try { await api('PATCH', '/me', { nearbyVisible: true }); await refresh(); } catch (e) { toast((e as Error).message); } };
  const disable = async () => { await api('PATCH', '/me', { nearbyVisible: false }).catch(() => {}); setList(null); await refresh(); };
  if (!on) return (
    <Screen title="Play nearby" back>
      <Card><H size={22}>See who is around you</H><T>Turn this on to find players near you and be found by them.</T><T muted size={14}>Boardman keeps your position to roughly one kilometre and other players only see a range, such as under 5 km. It expires an hour after you last open this screen, and you can turn it off at any time.</T><Button title="Turn on nearby play" onPress={enable} /></Card>
    </Screen>
  );
  return (
    <Screen title="Play nearby" back onRefresh={load}>
      <Choice value={radius} onChange={setRadius} options={[5, 25, 50, 100].map((v) => ({ value: v, label: `${v} km` }))} />
      {problem && !list ? <Empty title={problem} action="Try again" onAction={() => locate().then(load, (e) => setProblem(e.message))} /> : !list ? <Loading /> : !list.length ? <Empty title="Nobody nearby yet" text="Try a wider range, or play anywhere." action="Play anywhere" onAction={() => router.push('/match')} />
        : <Card style={{ gap: 2 }}>{list.map((p) => <PlayerRow key={p.userId} p={p} sub={p.distance}><Button small title="Invite" disabled={!p.online} onPress={() => router.push(`/create?invite=${p.userId}`)} /></PlayerRow>)}</Card>}
      <Button kind="quiet" small title="Turn off nearby play" onPress={disable} />
    </Screen>
  );
}
