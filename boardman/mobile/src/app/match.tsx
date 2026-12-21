import type { GameId } from '@boardman/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { GameArt } from '@/GameArt';
import { api, send } from '@/lib/api';
import { useApp } from '@/lib/live';
import { C } from '@/theme';
import { Button, Choice, H, Loading, Screen, T, Toggle } from '@/ui';

export default function Match() {
  const p = useLocalSearchParams<{ game?: GameId }>();
  const { games, listen, toast, connected } = useApp();
  const [game, setGame] = useState<GameId>(p.game ?? 'chess');
  const [seats, setSeats] = useState(2);
  const [skill, setSkill] = useState(true);
  const [since, setSince] = useState<number | null>(null);
  const [, tick] = useState(0);
  const searching = useRef(false);
  const g = games.find((x) => x.id === game);
  useEffect(() => { if (g && seats > g.maxPlayers) setSeats(g.maxPlayers); }, [g, seats]);
  useEffect(() => listen((m) => { if (m.t === 'matched') { searching.current = false; setSince(null); router.replace(`/room/${m.room}`); } }), [listen]);
  useEffect(() => { if (!since) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [since]);
  const join = () => send('/matchmaking', { game, seats, skillBased: skill });
  // The server drops people who disconnect from the queue, so rejoin after a reconnect.
  useEffect(() => { if (connected && searching.current) void join().catch(() => {}); }, [connected]);
  useEffect(() => () => { if (searching.current) void api('DELETE', '/matchmaking').catch(() => {}); }, []);
  const stop = async () => { searching.current = false; setSince(null); await api('DELETE', '/matchmaking').catch(() => {}); };
  const start = async () => { try { await join(); searching.current = true; setSince(Date.now()); } catch (e) { toast((e as Error).message); } };
  if (!g) return <Screen title="Play anywhere" back><Loading /></Screen>;
  const secs = since ? Math.floor((Date.now() - since) / 1000) : 0;
  if (since) return (
    <Screen title="Play anywhere" back>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18 }}>
        <View style={{ borderRadius: 24, overflow: 'hidden' }}><GameArt game={game} size={170} /></View>
        <H size={26}>Finding {seats === 2 ? 'an opponent' : `${seats - 1} opponents`}</H>
        <T muted center>{g.name}. Searching for {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}{skill && secs > 15 ? '. Widening the skill range.' : ''}</T>
        <ActivityIndicator color={C.gold} size="large" />
        {secs > 40 && <T muted center size={14}>It is quiet right now. You can open a public room and wait there instead.</T>}
        <Button kind="quiet" title="Stop searching" onPress={stop} />
        {secs > 40 && <Button title="Create a room" onPress={async () => { await stop(); router.replace(`/create?game=${game}`); }} />}
      </View>
    </Screen>
  );
  return (
    <Screen title="Play anywhere" back>
      <View style={{ alignItems: 'center' }}><View style={{ borderRadius: 24, overflow: 'hidden' }}><GameArt game={game} size={150} /></View></View>
      <Choice scroll value={game} onChange={setGame} options={games.map((x) => ({ value: x.id, label: x.name }))} />
      {g.maxPlayers > g.minPlayers && <View style={{ gap: 8 }}><T bold>Players</T><Choice value={seats} onChange={setSeats} options={Array.from({ length: g.maxPlayers - g.minPlayers + 1 }, (_, i) => ({ value: g.minPlayers + i, label: String(g.minPlayers + i) }))} /></View>}
      <Toggle label="Match my skill level" hint="Turn off to accept anyone straight away" value={skill} onChange={setSkill} />
      <Button title="Find a game" onPress={start} />
      <Button kind="quiet" icon="book" title={`How ${g.name} is played`} onPress={() => router.push(`/rules/${game}`)} />
    </Screen>
  );
}
