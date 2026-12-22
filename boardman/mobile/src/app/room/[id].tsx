import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Share, useWindowDimensions, View } from 'react-native';
import { BOARDS, scoreLabel, seatColor } from '@/boards';
import { GameArt } from '@/GameArt';
import { APP_URL, get, send } from '@/lib/api';
import { Confetti } from '@/fx';
import { buzz, play, prefs, setPref } from '@/lib/feedback';
import { useApp, useRoom } from '@/lib/live';
import type { PlayerCard, Room, Session } from '@/lib/types';
import { PlayerRow } from '@/PlayerRow';
import { ReportSheet } from '@/ReportSheet';
import { C, coins, F } from '@/theme';
import { Avatar, Button, Card, Coins, Empty, Field, H, Icon, IconButton, Loading, Pill, Row, Screen, Sheet, T, Toggle } from '@/ui';

function useNow(on: boolean, ms = 250) { const [n, set] = useState(Date.now()); useEffect(() => { if (!on) return; const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [on, ms]); return n; }

export default function RoomScreen() {
  const { id, code } = useLocalSearchParams<{ id: string; code?: string }>();
  const { me, refresh } = useApp();
  const { room, error, reload, skew } = useRoom(id, code);
  const status = room?.status;
  useEffect(() => { void refresh().catch(() => {}); }, [status, refresh]);
  if (!me || !room) return <Screen title="Boardroom" back><Loading error={error} onRetry={reload} /></Screen>;
  return room.session ? <Table key={room.id} room={room} me={me.id} skew={skew} reload={reload} /> : <Lobby key={room.id} room={room} me={me.id} skew={skew} code={code} reload={reload} />;
}

function Prize({ room }: { room: Room }) {
  if (!room.stake) return null;
  return (
    <Card style={{ backgroundColor: C.green }}>
      <Row style={{ justifyContent: 'space-between' }}><View><T size={13} color={C.onGreen}>Each player stakes</T><Coins n={room.stake} size={18} color={C.text} /></View><View style={{ alignItems: 'flex-end' }}><T size={13} color={C.onGreen}>Winner receives</T><Coins n={room.prize} size={24} /></View></Row>
      <T size={13} color={C.onGreen}>Prize pool {coins(room.pool)}, less {room.commissionBps / 100}% Boardman commission ({coins(room.pool - room.prize)}). A draw returns every stake.</T>
    </Card>
  );
}

function Lobby({ room, me, skew, code, reload }: { room: Room; me: string; skew: number; code?: string; reload: () => unknown }) {
  const { toast, me: account } = useApp();
  const [inviting, setInviting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const mine = room.players.find((p) => p.userId === me), host = room.hostId === me;
  const waiting = room.status === 'open' || room.status === 'countdown';
  const now = useNow(room.status === 'countdown') + skew;
  const left = room.startsAt ? Math.max(0, Math.ceil((Date.parse(room.startsAt) - now) / 1000)) : 0;
  const act = (fn: () => Promise<unknown>) => async () => { try { await fn(); } catch (e) { toast((e as Error).message); } await reload(); };
  const url = `${APP_URL}/join/${room.code}`;
  const share = async () => {
    const message = `Join me for ${room.gameName} on Boardman. Room code ${room.code}. ${url}`;
    if (Platform.OS === 'web') { await Clipboard.setStringAsync(url); toast('Invitation link copied', 'info'); } else await Share.share({ message });
  };
  const missing = room.players.filter((p) => !p.ready || !p.online);
  const note = room.status === 'countdown' ? `Starting in ${left}` : room.players.length < room.seats ? `Waiting for ${room.seats - room.players.length} more` : missing.length ? `Waiting for ${missing.map((p) => (p.userId === me ? 'you' : p.username)).join(', ')}` : 'Starting';
  return (
    <Screen title={room.gameName} back right={<IconButton icon="book" label="Rules" onPress={() => router.push(`/rules/${room.game}`)} />}>
      <Row gap={16}>
        <View style={{ borderRadius: 16, overflow: 'hidden' }}><GameArt game={room.game} size={92} /></View>
        <View style={{ flex: 1, gap: 6 }}><H size={24}>{waiting ? note : room.status === 'expired' ? 'Room expired' : 'Room closed'}</H>
          <Row gap={6} style={{ flexWrap: 'wrap' }}><Pill text={room.visibility === 'public' ? 'Public' : 'Private'} />{!room.stake && <Pill text="Free" color={C.success} />}{room.allowSpectators && <Pill text="Spectators" />}</Row></View>
      </Row>
      <Prize room={room} />
      {!waiting ? <Empty title={room.closeReason ?? 'This room has closed'} text={room.stake ? 'Every stake was returned.' : undefined} action="Back to boardrooms" onAction={() => router.replace('/rooms')} /> : <>
        <Card style={{ gap: 4 }}>
          {Array.from({ length: room.seats }, (_, i) => {
            const p = room.players.find((x) => x.seat === i);
            return p ? (
              <Row key={i} style={{ minHeight: 58 }} gap={12}><Avatar id={p.userId} name={p.username} version={p.avatarVersion} online={p.online} /><View style={{ flex: 1 }}><T bold>{p.username}{p.userId === me ? ' (you)' : ''}</T><T muted size={13}>{p.userId === room.hostId ? 'Host, ' : ''}rating {p.rating}</T></View><Pill text={!p.online ? 'Away' : p.ready ? 'Ready' : 'Not ready'} color={p.ready && p.online ? C.success : C.muted} /></Row>
            ) : <Row key={i} style={{ minHeight: 58 }} gap={12}><View style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.muted }} /><T muted style={{ flex: 1 }}>Open seat</T>{mine && <Button small kind="green" title="Invite" onPress={() => setInviting(true)} />}</Row>;
          })}
        </Card>
        {room.invitations.filter((i) => i.status !== 'accepted').length > 0 && <Card style={{ gap: 6 }}><T bold>Invited</T>{room.invitations.filter((i) => i.status !== 'accepted').map((i) => <Row key={i.userId} style={{ justifyContent: 'space-between' }}><T>{i.username}</T><T muted size={14}>{i.status === 'pending' ? 'No answer yet' : 'Declined'}</T></Row>)}</Card>}
        {mine ? <>
          <Button title={mine.ready ? 'Not ready' : 'I am ready'} kind={mine.ready ? 'quiet' : 'gold'} onPress={act(() => send(`/rooms/${room.id}/ready`, { ready: !mine.ready }))} />
          {room.players.length < room.seats && room.code && <Card><Row><View style={{ flex: 1 }}><T muted size={13}>Room code</T><H size={26} style={{ letterSpacing: 3 }}>{room.code}</H></View><Button small icon="share" title="Share invitation" onPress={share} /></Row></Card>}
          <Button kind="quiet" title={host ? 'Close room' : 'Leave room'} onPress={async () => { await act(() => send(`/rooms/${room.id}/leave`))(); if (!host) router.replace('/rooms'); }} />
        </> : room.players.length < room.seats ? <>
          <Button title={room.stake ? `Accept for ${coins(room.stake)} Boardcoins` : 'Join game'} onPress={room.stake ? () => setConfirm(true) : act(() => send(`/rooms/${room.id}/join`, { code }))} />
          {!!room.stake && account?.stakingBlock && <T center color={C.gold}>{account.stakingBlock}</T>}
        </> : <T center muted>This room is full{room.allowSpectators ? '. You can watch when it starts.' : '.'}</T>}
      </>}
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="Accept this challenge?">
        <Prize room={room} />
        <T>{coins(room.stake)} Boardcoins move from your available balance and are held until the game ends. If you leave after it starts, or stay offline for too long, you forfeit them.</T>
        <T muted>You have {coins(account?.available ?? 0)} available.</T>
        <Button title={`Stake ${coins(room.stake)} and join`} disabled={(account?.available ?? 0) < room.stake} onPress={async () => { setConfirm(false); await act(() => send(`/rooms/${room.id}/join`, { code }))(); }} />
      </Sheet>
      {inviting && <InviteSheet room={room} onClose={() => setInviting(false)} />}
    </Screen>
  );
}

function InviteSheet({ room, onClose }: { room: Room; onClose: () => void }) {
  const { toast } = useApp();
  const [list, setList] = useState<PlayerCard[] | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        if (q.trim().length >= 2) return setList(await get(`/players?q=${encodeURIComponent(q.trim())}`));
        const [f, o] = await Promise.all([get<PlayerCard[]>('/friends'), get<PlayerCard[]>('/players/online')]);
        const friends = f.filter((p) => p.friendship === 'accepted' && p.online);
        setList([...friends, ...o.filter((p) => !friends.some((x) => x.userId === p.userId))]);
      } catch (e) { toast((e as Error).message); }
    }, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q, toast]);
  const state = (p: PlayerCard) => room.invitations.find((i) => i.userId === p.userId)?.status;
  return (
    <Sheet open onClose={onClose} title="Invite players">
      <Field label="Search" placeholder="Username or player ID" value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} />
      {!list ? <Loading /> : !list.length ? <Empty title={q ? 'No player found' : 'Nobody is online right now'} text={q ? undefined : 'Share the room code instead.'} /> : list.filter((p) => !room.players.some((x) => x.userId === p.userId)).map((p) => (
        <PlayerRow key={p.userId} p={p} sub={p.friendship === 'accepted' ? 'Friend' : undefined}><Button small title={state(p) === 'pending' ? 'Invited' : 'Invite'} disabled={state(p) === 'pending'} onPress={async () => { try { await send(`/rooms/${room.id}/invite`, { userId: p.userId }); } catch (e) { toast((e as Error).message); } }} /></PlayerRow>))}
    </Sheet>
  );
}

const clock = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function Table({ room, me, skew, reload }: { room: Room; me: string; skew: number; reload: () => unknown }) {
  const { width: screen } = useWindowDimensions();
  const { toast, connected } = useApp();
  const s = room.session as Session;
  const width = Math.min(screen - 24, 560);
  const [sheet, setSheet] = useState<'menu' | 'chat' | 'resign' | 'report' | null>(null);
  const [hideResult, setHideResult] = useState(false);
  const [, redraw] = useState(0);
  const over = s.status !== 'active';
  const now = useNow(!over) + skew;
  const who = s.players.map((p) => room.players.find((x) => x.userId === p.userId)!);
  const names = s.players.map((p, i) => (p.userId === me ? 'You' : who[i].username));
  const myTurn = !over && s.seat !== null && !s.eliminated && s.actors.includes(s.seat);
  const Board = BOARDS[room.game];

  // Sound and vibration follow what changed since the last update.
  const seen = useRef({ version: s.version, turn: myTurn, over });
  useEffect(() => {
    const was = seen.current;
    if (over && !was.over) { const won = s.result?.winners.includes(me); play(won ? 'win' : 'end'); buzz(won ? 'win' : 'turn'); }
    else if (myTurn && !was.turn) { play('turn'); buzz('turn'); }
    else if (s.version !== was.version) play((room.game === 'ludo' && (s.view.phase === 'move' || s.view.last?.note === 'No move available')) || (room.game === 'monopoly' && s.view.dice) ? 'dice' : 'move');
    seen.current = { version: s.version, turn: myTurn, over };
  }, [s.version, myTurn, over]);

  const busy = useRef(false);
  const move = useCallback(async (m: object) => {
    if (busy.current) return false;
    busy.current = true;
    buzz('tap');
    try { await send(`/rooms/${room.id}/move`, { version: s.version, move: m }); await reload(); return true; } catch (e: any) {
      if (e.code !== 'stale') toast(e.message);
      await reload();
      return false;
    } finally { busy.current = false; }
  }, [room.id, s.version, reload, toast]);

  const remaining = (i: number) => {
    const p = s.players[i], active = s.actors[0] === i;
    if (s.clock === 'match') return clock(p.clockMs! - (active && !over ? now - Date.parse(s.turnStartedAt) : 0));
    return active && s.deadline ? clock(Date.parse(s.deadline) - now) : null;
  };
  const low = s.deadline && Date.parse(s.deadline) - now < 6000;
  const latest = room.messages.at(-1);
  const fresh = latest && now - Date.parse(latest.at) < 7000;
  return (
    <Screen pad={false} title={room.gameName} back right={<>
      {room.watching > 0 && <Row gap={4} style={{ paddingHorizontal: 6 }}><Icon name="eye" size={16} color={C.muted} /><T muted size={13}>{room.watching}</T></Row>}
      <IconButton icon="chat" label="Chat" onPress={() => setSheet('chat')} /><IconButton icon="gear" label="Game settings" onPress={() => setSheet('menu')} /></>}>
      <View style={{ paddingHorizontal: 12, gap: 12, paddingBottom: 20 }}>
        {!connected && !over && <Card style={{ backgroundColor: '#5A2523', paddingVertical: 8 }}><T bold center size={14}>Reconnecting. Your place is held for about a minute.</T></Card>}
        {room.stake > 0 && <Row style={{ justifyContent: 'space-between', backgroundColor: C.green, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 }}><Row gap={6}><T size={14} color={C.onGreen}>Pool</T><Coins n={room.pool} color={C.text} /></Row><Row gap={6}><T size={14} color={C.onGreen}>Winner gets</T><Coins n={room.prize} /></Row></Row>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {s.players.map((p, i) => {
            const active = !over && s.actors.includes(i), t = remaining(i);
            return (
              <Pressable key={i} accessibilityRole="button" accessibilityLabel={`${names[i]}, ${scoreLabel(room.game, s.scores[i])}${active ? ', to play' : ''}`} onPress={() => p.userId !== me && router.push(`/player/${p.userId}`)}
                style={{ flexBasis: '47%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 9, padding: 8, borderRadius: 14, backgroundColor: C.surface, borderWidth: 2, borderColor: active ? C.gold : C.surface, opacity: p.eliminated ? 0.45 : 1 }}>
                <Avatar id={p.userId} name={who[i].username} version={who[i].avatarVersion} size={36} ring={seatColor(room.game, s.view, i)} />
                <View style={{ flex: 1 }}><T bold size={14} lines={1}>{names[i]}</T><T size={12.5} muted lines={1}>{p.eliminated ? 'Left' : p.disconnectedAt && !over ? 'Reconnecting' : scoreLabel(room.game, s.scores[i])}</T></View>
                {t && !p.eliminated && <T bold size={15} color={active && low ? C.errorText : active ? C.gold : C.muted} style={{ fontVariant: ['tabular-nums'], fontFamily: F.bold }}>{t}</T>}
              </Pressable>
            );
          })}
        </View>
        <Row style={{ minHeight: 24, justifyContent: 'center' }}>
          {fresh ? <T bold lines={1}>{latest.userId === me ? 'You' : latest.username}: {latest.body}</T> : <T bold color={myTurn ? C.gold : C.muted}>{over ? s.result?.reason ?? room.closeReason ?? 'Game over' : myTurn ? 'Your turn' : s.seat === null ? `Watching. ${names[s.actors[0]]} to play` : `${names[s.actors[0]]} to play`}</T>}
        </Row>
        <Board view={s.view} session={s} seat={s.seat} myTurn={myTurn} names={names} width={width} send={move} />
        {over && hideResult && <Button title="Show result" onPress={() => setHideResult(false)} />}
      </View>
      <Sheet open={sheet === 'menu'} onClose={() => setSheet(null)} title="Game settings">
        <Toggle label="Sound" value={prefs.sound} onChange={(v) => { void setPref('sound', v); redraw((n) => n + 1); }} />
        <Toggle label="Vibration" value={prefs.vibration} onChange={(v) => { void setPref('vibration', v); redraw((n) => n + 1); }} />
        <Button kind="quiet" icon="book" title="Rules" onPress={() => { setSheet(null); router.push(`/rules/${room.game}`); }} />
        <Button kind="quiet" title="Report a problem" onPress={() => setSheet('report')} />
        {s.seat !== null && !over && !s.eliminated && <Button kind="danger" icon="flag" title="Resign" onPress={() => setSheet('resign')} />}
      </Sheet>
      <Sheet open={sheet === 'resign'} onClose={() => setSheet(null)} title="Resign this game?">
        <T>{room.stake ? `You lose your stake of ${coins(room.stake)} Boardcoins.` : 'This counts as a loss.'}</T>
        <Button kind="danger" title="Resign" onPress={async () => { try { await send(`/rooms/${room.id}/resign`); } catch (e) { toast((e as Error).message); } setSheet(null); await reload(); }} /><Button kind="quiet" title="Keep playing" onPress={() => setSheet(null)} />
      </Sheet>
      <Chat open={sheet === 'chat'} onClose={() => setSheet(null)} room={room} me={me} canWrite={s.seat !== null} />
      <ReportSheet open={sheet === 'report'} onClose={() => setSheet(null)} room={room.id} />
      <Result open={over && !hideResult} onClose={() => setHideResult(true)} room={room} me={me} names={names} />
    </Screen>
  );
}

function Chat({ open, onClose, room, me, canWrite }: { open: boolean; onClose: () => void; room: Room; me: string; canWrite: boolean }) {
  const { toast } = useApp();
  const [text, setText] = useState('');
  const say = async (body: string) => { try { await send(`/rooms/${room.id}/chat`, { body }); setText(''); } catch (e) { toast((e as Error).message); } };
  return (
    <Sheet open={open} onClose={onClose} title="Chat">
      {room.messages.length ? room.messages.map((m) => <T key={m.id}><T bold color={m.userId === me ? C.gold : C.text}>{m.userId === me ? 'You' : m.username}  </T>{m.body}</T>) : <T muted>No messages yet</T>}
      {canWrite ? <>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>{['Good luck', 'Nice move', 'Thinking', 'Ouch', 'Good game'].map((q) => <Button key={q} small kind="quiet" title={q} onPress={async () => { await say(q); onClose(); }} />)}</Row>
        <Row style={{ alignItems: 'flex-end' }}><View style={{ flex: 1 }}><Field label="Message" value={text} onChangeText={setText} maxLength={200} onSubmitEditing={() => text.trim() && say(text)} /></View><Button title="Send" disabled={!text.trim()} onPress={() => say(text)} /></Row>
      </> : <T muted size={14}>Only the players can write here.</T>}
    </Sheet>
  );
}

function Result({ open, onClose, room, me, names }: { open: boolean; onClose: () => void; room: Room; me: string; names: string[] }) {
  const { toast } = useApp();
  const s = room.session!, r = s.result;
  const won = r?.winners.includes(me), played = s.seat !== null;
  const winners = r?.winners.map((w) => names[s.players.findIndex((p) => p.userId === w)]) ?? [];
  const title = !r ? 'Game cancelled' : r.draw ? 'A draw' : won ? 'You won' : `${winners.join(' and ')} won`;
  const screen = useWindowDimensions();
  const share = r && !r.draw && r.winners.length ? Math.floor(room.prize / r.winners.length) : 0;
  return (
    <Sheet open={open} onClose={onClose} title={title} over={won && !r?.draw && <Confetti width={screen.width} height={screen.height} />}>
      <T size={16}>{r?.reason ?? room.closeReason}</T>
      {room.stake > 0 && <Card style={{ backgroundColor: C.green }}>{!r || r.draw ? <T bold>Every stake was returned in full.</T> : won ? <><T color={C.onGreen}>Added to your wallet</T><Coins n={share} size={30} /></> : <Row style={{ justifyContent: 'space-between' }}><T color={C.onGreen}>Prize</T><Coins n={share} size={20} /></Row>}</Card>}
      {r && <Card style={{ gap: 6 }}>{s.players.map((p, i) => <Row key={i} style={{ justifyContent: 'space-between' }}><Row gap={8}><View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: seatColor(room.game, s.view, i) }} /><T bold={r.winners.includes(p.userId)}>{names[i]}</T></Row><T muted>{scoreLabel(room.game, r.scores[i])}</T></Row>)}</Card>}
      {played && r && <Button title={room.rematchRoom ? 'Join the rematch' : 'Rematch'} onPress={async () => { try { const n = await send(`/rooms/${room.id}/rematch`); router.replace(`/room/${n.id}`); } catch (e) { toast((e as Error).message); } }} />}
      <Button kind="quiet" title="View the board" onPress={onClose} />
      <Button kind="quiet" title="Home" onPress={() => { onClose(); router.replace('/'); }} />
    </Sheet>
  );
}
