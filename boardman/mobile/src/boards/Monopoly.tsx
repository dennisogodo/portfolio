import { groupProps, SPACES, spacePrice } from '@boardman/engine';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Dice, Drop, Walker, Wood } from '@/fx';
import { C, coins, F, SEAT } from '@/theme';
import { Button, Card, Choice, Field, H, Row, Sheet, T } from '@/ui';
import { BoardArt, BoardState, box, HUE, K, Piece, PIECE_NAMES, SIZE } from './MonopolyArt';
import type { BoardProps } from './types';

export function MonopolyBoard({ view, session, seat, myTurn, width, names, send }: BoardProps) {
  const [open, setOpen] = useState<number | null>(null);
  const [trading, setTrading] = useState(false);
  const rim = 7, inner = width - rim * 2, u = inner / SIZE, w = u * 1.12;
  // The dice tumble on the update that leaves the roll phase.
  const was = useRef({ phase: view.phase, version: session.version }), roll = useRef(0);
  if (was.current.version !== session.version) { if (was.current.phase === 'roll' && view.dice) roll.current = session.version; was.current = { phase: view.phase, version: session.version }; }
  const here = view.pos[view.turn];
  const text = (t: string) => t.replace(/\{(\d)\}/g, (_, i) => names[Number(i)]);
  const debt = view.debts[0], myDebt = myTurn && debt?.seat === seat;
  const free = myTurn && !debt && !view.trade && !view.auction;
  const act = (type: string, extra: object = {}) => send({ type, ...extra });
  return (
    <View style={{ gap: 14 }}>
      <View key={width} style={{ width, height: width, borderRadius: 10, boxShadow: '0 10px 24px rgba(0,0,0,0.5)' }}>
        <Wood w={width} h={width} tone="#5B3420" r={10} />
        <View style={{ position: 'absolute', left: rim, top: rim, width: inner, height: inner }}>
          <BoardArt size={inner} />
          <BoardState size={inner} deeds={view.deeds} here={here} />
          {SPACES.map((sp, i) => { const b = box(i); return <Pressable key={i} accessibilityRole="button" accessibilityLabel={`${sp.name}${view.deeds[i] ? `, owned by ${names[view.deeds[i].owner]}` : ''}`} onPress={() => setOpen(i)} style={{ position: 'absolute', left: b.x * u, top: b.y * u, width: b.w * u, height: b.h * u }} />; })}
          <View pointerEvents="none" style={{ position: 'absolute', left: K * u, right: K * u, bottom: K * u + 6, alignItems: 'center', gap: 4 }}>
            <Row gap={8} style={{ opacity: view.dice ? 1 : 0 }}>{(view.dice ?? [null, null]).map((n: number | null, i: number) => <Dice key={i} n={n} roll={roll.current} size={Math.min(44, u * 1.35)} />)}</Row>
            <View style={{ backgroundColor: 'rgba(5,30,44,0.75)', borderRadius: 9, paddingHorizontal: 9 }}><T size={12} bold color="#fff">Round {view.round} of {view.maxRounds}</T></View>
          </View>
          {view.pos.map((p: number, i: number) => {
            if (view.out[i]) return null;
            const n = [0, 1, 2, 3].filter((k) => k < i && !view.out[k] && view.pos[k] === p).length;
            const dx = ((n % 2) - 0.25) * u * 0.42, dy = ((n >> 1) - 0.25) * u * 0.42;
            return (
              <Walker key={i} at={p} wait={450} style={{ zIndex: i === view.turn ? 9 : 5 }} spot={(q) => { const b = box(q); return { x: (b.x + b.w / 2) * u - w / 2, y: (b.y + b.h / 2) * u - w * 0.62 }; }}
                path={(from, to) => { const d = (to - from + 40) % 40; return d <= 12 ? Array.from({ length: d }, (_, k) => (from + k + 1) % 40) : [to]; }}>
                <View pointerEvents="none" style={{ marginLeft: dx, marginTop: dy }}><Piece seat={i} w={w} jailed={view.jail[i] >= 0} /></View>
              </Walker>
            );
          })}
        </View>
      </View>

      <Card style={{ gap: 2, paddingVertical: 10 }}>{view.log.length ? view.log.slice(-3).map((l: string, i: number, a: string[]) => <T key={`${view.log.length}-${i}`} size={14} muted={i < a.length - 1} bold={i === a.length - 1} lines={2}>{text(l)}</T>) : <T muted size={14}>Roll the dice to begin</T>}</Card>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {names.map((n, i) => <Row key={i} gap={7} style={{ backgroundColor: C.surface, borderRadius: 12, borderWidth: 1.5, borderColor: SEAT[i], paddingHorizontal: 9, paddingVertical: 5, opacity: view.out[i] ? 0.4 : 1 }}><View accessibilityLabel={PIECE_NAMES[i]}><Piece seat={i} w={26} /></View><T size={13} lines={1} style={{ maxWidth: 90 }}>{n}</T><T size={14} bold>{view.out[i] ? 'Out' : coins(view.cash[i])}</T></Row>)}
      </Row>

      {view.trade && <TradeCard trade={view.trade} names={names} mine={view.trade.to === seat} act={act} />}
      {debt && <Card style={{ borderWidth: 1, borderColor: C.error }}><T bold>{myDebt ? 'You owe' : `${names[debt.seat]} owes`} {coins(debt.amount)} to {debt.to === null ? 'the bank' : names[debt.to]}</T>
        {myDebt && <><T muted size={14}>You have {coins(view.cash[seat!])}. Tap your properties to sell buildings or mortgage, then pay.</T><Row><Button style={{ flex: 1 }} title="Pay" disabled={view.cash[seat!] < debt.amount} onPress={() => act('settle')} /><Button style={{ flex: 1 }} kind="danger" title="Go bankrupt" onPress={() => act('bankrupt')} /></Row></>}</Card>}
      {view.auction && !debt && <Auction view={view} names={names} mine={myTurn} cash={seat === null ? 0 : view.cash[seat]} act={act} />}
      {free && view.phase === 'roll' && <Row><Button style={{ flex: 1 }} title={view.jail[seat!] >= 0 ? 'Roll for doubles' : 'Roll dice'} onPress={() => act('roll')} />
        {view.jail[seat!] >= 0 && <Button kind="quiet" title="Pay 50" disabled={view.cash[seat!] < 50} onPress={() => act('pay_jail')} />}{view.jail[seat!] >= 0 && view.jailCards[seat!].length > 0 && <Button kind="quiet" title="Use card" onPress={() => act('use_card')} />}</Row>}
      {free && view.phase === 'buy' && <Card><Drop key={here} from={24}><Title i={here} /></Drop><Row><Button style={{ flex: 1 }} title={`Buy for ${spacePrice(here)}`} disabled={view.cash[seat!] < spacePrice(here)} onPress={() => act('buy')} /><Button style={{ flex: 1 }} kind="quiet" title="Auction it" onPress={() => act('decline')} /></Row></Card>}
      {free && view.phase === 'act' && <Button title={view.again ? 'Doubles: roll again' : 'End turn'} onPress={() => act('end')} />}
      {free && view.phase !== 'buy' && <Button small kind="quiet" title="Offer a trade" disabled={view.tradesThisTurn >= 3} onPress={() => setTrading(true)} />}
      {seat !== null && <Holdings view={view} seat={seat} onOpen={setOpen} />}

      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open === null ? '' : SPACES[open].name}>{open !== null && <Deed i={open} view={view} names={names} act={act} />}</Sheet>
      {trading && seat !== null && <TradeSheet view={view} seat={seat} names={names} onClose={() => setTrading(false)} act={act} />}
    </View>
  );
}
type Act = (type: string, extra?: object) => Promise<boolean>;

/** The title deed card, coloured like the space on the board. */
const Title = ({ i }: { i: number }) => {
  const sp = SPACES[i];
  const line = (a: string, b: number) => <Row key={a} style={{ justifyContent: 'space-between' }}><T size={13} color="#3A4A41">{a}</T><T size={13} bold color={C.ink}>{coins(b)}</T></Row>;
  return (
    <View style={{ backgroundColor: '#FFFDF3', borderRadius: 12, padding: 7, alignSelf: 'center', width: '100%', maxWidth: 270, boxShadow: '0 6px 16px rgba(0,0,0,0.4)' }}>
      <View style={{ borderWidth: 1.5, borderColor: '#24352C', borderRadius: 7, overflow: 'hidden' }}>
        <View style={{ backgroundColor: sp.kind === 'street' ? HUE[sp.group] : '#2B3A67', paddingVertical: 8, borderBottomWidth: 1.5, borderColor: '#24352C' }}><T center size={11} bold color={sp.kind === 'street' && ['yellow', 'sky', 'orange'].includes(sp.group) ? C.ink : '#fff'}>TITLE DEED</T><H size={21} style={{ textAlign: 'center', color: sp.kind === 'street' && ['yellow', 'sky', 'orange'].includes(sp.group) ? C.ink : '#fff', fontFamily: F.bold }}>{sp.name}</H></View>
        <View style={{ padding: 10, gap: 2 }}>
          {sp.kind === 'street' ? <>{['Rent', 'With 1 house', 'With 2 houses', 'With 3 houses', 'With 4 houses', 'With a hotel'].map((l, k) => line(l, sp.rent[k]))}{line('Each building costs', sp.house)}</> : sp.kind === 'station' ? [25, 50, 100, 200].map((r, k) => line(k ? `Rent with ${k + 1} stations` : 'Rent', r)) : <T size={13} color="#3A4A41">Rent is 4 times the roll, or 10 times when both utilities have one owner.</T>}
        </View>
      </View>
    </View>
  );
};
const Swatch = ({ i }: { i: number }) => { const s = SPACES[i]; return <View style={{ width: 12, height: 20, borderRadius: 3, backgroundColor: s.kind === 'street' ? HUE[s.group] : '#8E9A92' }} />; };
function Holdings({ view, seat, onOpen }: { view: any; seat: number; onOpen: (i: number) => void }) {
  const mine = Object.keys(view.deeds).map(Number).filter((i) => view.deeds[i].owner === seat);
  if (!mine.length) return null;
  return <View style={{ gap: 8 }}><T bold>Your properties</T><Row gap={8} style={{ flexWrap: 'wrap' }}>{mine.map((i) => <Pressable key={i} accessibilityRole="button" accessibilityLabel={SPACES[i].name} onPress={() => onOpen(i)} style={{ flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: C.surface, borderRadius: 9, paddingHorizontal: 9, minHeight: 40, opacity: view.deeds[i].mortgaged ? 0.55 : 1 }}><Swatch i={i} /><T size={13}>{SPACES[i].name}{view.deeds[i].houses ? ` (${view.deeds[i].houses === 5 ? 'hotel' : view.deeds[i].houses})` : view.deeds[i].mortgaged ? ' (mortgaged)' : ''}</T></Pressable>)}</Row></View>;
}
function Deed({ i, view, names, act }: { i: number; view: any; names: string[]; act: Act }) {
  const sp = SPACES[i], d = view.deeds[i];
  const line = (a: string, b: string | number) => <Row key={a} style={{ justifyContent: 'space-between' }}><T muted>{a}</T><T bold>{typeof b === 'number' ? coins(b) : b}</T></Row>;
  return <>
    {'price' in sp && <Title i={i} />}
    {'price' in sp && line('Owner', d ? names[d.owner] : 'For sale')}
    {'price' in sp && line('Price', sp.price)}
    {sp.kind === 'street' && <T muted size={13}>Base rent doubles when one player owns all {groupProps(i).length} in the group.</T>}
    {sp.kind === 'tax' && line('Pay the bank', sp.amount)}
    {sp.kind === 'jail' && <T muted>Just visiting, unless you were sent here.</T>}
    {(sp.kind === 'fortune' || sp.kind === 'community') && <T muted>Draw a card.</T>}
    {sp.kind === 'go' && <T muted>Collect 200 each time you pass.</T>}
    {sp.kind === 'parking' && <T muted>Nothing happens here.</T>}
    <Row style={{ flexWrap: 'wrap' }}>
      {view.can.build.includes(i) && <Button small title="Build" onPress={() => act('build', { prop: i })} />}
      {view.can.sell.includes(i) && <Button small kind="quiet" title="Sell building" onPress={() => act('sell', { prop: i })} />}
      {view.can.mortgage.includes(i) && <Button small kind="quiet" title={`Mortgage for ${spacePrice(i) / 2}`} onPress={() => act('mortgage', { prop: i })} />}
      {view.can.unmortgage.includes(i) && <Button small title={`Lift for ${Math.ceil(spacePrice(i) * 0.55)}`} onPress={() => act('unmortgage', { prop: i })} />}
    </Row>
  </>;
}
function Auction({ view, names, mine, cash, act }: { view: any; names: string[]; mine: boolean; cash: number; act: Act }) {
  const a = view.auction;
  return <Card><Row><Swatch i={a.prop} /><T bold style={{ flex: 1 }}>Auction: {SPACES[a.prop].name}</T><T muted size={14}>listed at {spacePrice(a.prop)}</T></Row>
    <T>{a.leader === null ? 'No bids yet' : `${names[a.leader]} leads with ${coins(a.bid)}`}</T>
    {mine ? <Row gap={8}>{[1, 10, 50].map((n) => <Button key={n} small style={{ flex: 1 }} title={coins(a.bid + n)} disabled={a.bid + n > cash} onPress={() => act('bid', { amount: a.bid + n })} />)}<Button small kind="quiet" style={{ flex: 1 }} title="Pass" onPress={() => act('pass')} /></Row> : <T muted size={14}>{names[a.bidder]} is deciding</T>}
  </Card>;
}
const list = (side: any) => [side.cash ? `${coins(side.cash)} cash` : '', ...side.props.map((p: number) => SPACES[p].name), side.jailCards ? 'jail card' : ''].filter(Boolean).join(', ') || 'nothing';
const TradeCard = ({ trade, names, mine, act }: { trade: any; names: string[]; mine: boolean; act: Act }) => (
  <Card style={{ borderWidth: 1, borderColor: C.gold }}><T bold>{names[trade.from]} offers {names[trade.to]} a trade</T><T>Gives: {list(trade.give)}</T><T>Wants: {list(trade.get)}</T>
    {mine && <Row><Button style={{ flex: 1 }} title="Accept" onPress={() => act('accept')} /><Button style={{ flex: 1 }} kind="quiet" title="Reject" onPress={() => act('reject')} /></Row>}</Card>
);
function TradeSheet({ view, seat, names, onClose, act }: { view: any; seat: number; names: string[]; onClose: () => void; act: Act }) {
  const others = names.map((_, i) => i).filter((i) => i !== seat && !view.out[i]);
  const [to, setTo] = useState(others[0]);
  const [mine, setMine] = useState<number[]>([]);
  const [theirs, setTheirs] = useState<number[]>([]);
  const [pay, setPay] = useState('');
  const [ask, setAsk] = useState('');
  useEffect(() => { setTheirs([]); setAsk(''); }, [to]);
  const props = (who: number) => Object.keys(view.deeds).map(Number).filter((i) => view.deeds[i].owner === who && !groupProps(i).some((j) => view.deeds[j]?.houses));
  const pick = (who: number, sel: number[], set: (v: number[]) => void) => props(who).length ? <Row gap={8} style={{ flexWrap: 'wrap' }}>{props(who).map((i) => { const on = sel.includes(i); return <Pressable key={i} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={SPACES[i].name} onPress={() => set(on ? sel.filter((x) => x !== i) : [...sel, i])} style={{ flexDirection: 'row', gap: 7, alignItems: 'center', minHeight: 40, paddingHorizontal: 10, borderRadius: 9, backgroundColor: on ? C.greenLift : C.raised, borderWidth: 1, borderColor: on ? C.gold : C.raised }}><Swatch i={i} /><T size={13}>{SPACES[i].name}</T></Pressable>; })}</Row> : <T muted size={14}>No property to trade</T>;
  const num = (v: string) => Math.max(0, parseInt(v, 10) || 0);
  return (
    <Sheet open onClose={onClose} title="Offer a trade">
      {others.length > 1 && <Choice options={others.map((i) => ({ value: i, label: names[i] }))} value={to} onChange={setTo} />}
      <T bold>You give</T>{pick(seat, mine, setMine)}<Field label="Cash you add" keyboardType="number-pad" value={pay} onChangeText={setPay} placeholder="0" hint={`You have ${coins(view.cash[seat])}`} />
      <T bold>{names[to]} gives</T>{pick(to, theirs, setTheirs)}<Field label="Cash you ask for" keyboardType="number-pad" value={ask} onChangeText={setAsk} placeholder="0" hint={`${names[to]} has ${coins(view.cash[to])}`} />
      <Button title="Send offer" disabled={!mine.length && !theirs.length && !num(pay) && !num(ask)} onPress={async () => { if (await act('trade', { to, give: { cash: num(pay), props: mine, jailCards: 0 }, get: { cash: num(ask), props: theirs, jailCards: 0 } })) onClose(); }} />
    </Sheet>
  );
}
