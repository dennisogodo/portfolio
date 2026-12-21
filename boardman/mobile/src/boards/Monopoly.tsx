import { groupProps, SPACES, spacePrice, type Group, type Space } from '@boardman/engine';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, G, Path, Rect, Text as SvgText } from 'react-native-svg';
import { C, coins, SEAT } from '@/theme';
import { Button, Card, Choice, Field, Row, Sheet, T } from '@/ui';
import { Die } from './Ludo';
import type { BoardProps } from './types';

const HUE: Record<Group, string> = { brown: '#8B5A3C', sky: '#8CC4DE', pink: '#C65B8E', orange: '#E08A3A', red: '#C8473F', yellow: '#E5C547', green: '#2F8F5B', navy: '#2F4E8C' };
const PAPER = '#DCE9DC';
// Board geometry in units: corners are 1.6, the nine spaces between them 1.0.
const K = 1.6, SIZE = 2 * K + 9;
function box(i: number): { x: number; y: number; w: number; h: number; side: number } {
  const side = Math.floor(i / 10), k = i % 10;
  const along = k === 0 ? 0 : K + (k - 1);
  const len = k === 0 ? K : 1;
  if (side === 0) return { x: SIZE - along - len, y: SIZE - K, w: len, h: K, side };
  if (side === 1) return { x: 0, y: SIZE - along - len, w: K, h: len, side };
  if (side === 2) return { x: along, y: 0, w: len, h: K, side };
  return { x: SIZE - K, y: along, w: K, h: len, side };
}
const MARK: Partial<Record<Space['kind'], string>> = { go: 'START', jail: 'JAIL', parking: 'REST', gotojail: 'GO TO JAIL', fortune: '?', community: 'C', tax: 'TAX', station: 'STN', utility: 'UTIL' };

export function MonopolyBoard({ view, seat, myTurn, width, names, send }: BoardProps) {
  const [open, setOpen] = useState<number | null>(null);
  const [trading, setTrading] = useState(false);
  const u = width / SIZE;
  const here = view.pos[view.turn];
  const text = (t: string) => t.replace(/\{(\d)\}/g, (_, i) => names[Number(i)]);
  const debt = view.debts[0], myDebt = myTurn && debt?.seat === seat;
  const free = myTurn && !debt && !view.trade && !view.auction;
  const act = (type: string, extra: object = {}) => send({ type, ...extra });
  return (
    <View style={{ gap: 14 }}>
      <View style={{ width, height: width, borderRadius: 8, overflow: 'hidden' }}>
        <Svg width={width} height={width} viewBox={`0 0 ${SIZE} ${SIZE}`}>
          <Rect width={SIZE} height={SIZE} fill={PAPER} />
          {SPACES.map((sp, i) => {
            const b = box(i), d = view.deeds[i];
            const strip = b.side === 0 ? { x: b.x, y: b.y, w: b.w, h: 0.32 } : b.side === 1 ? { x: b.x + b.w - 0.32, y: b.y, w: 0.32, h: b.h } : b.side === 2 ? { x: b.x, y: b.y + b.h - 0.32, w: b.w, h: 0.32 } : { x: b.x, y: b.y, w: 0.32, h: b.h };
            const cx = b.x + b.w / 2, cy = b.y + b.h / 2, corner = i % 10 === 0;
            const owned = b.side === 0 ? { x: b.x, y: SIZE - 0.2, w: b.w, h: 0.2 } : b.side === 1 ? { x: 0, y: b.y, w: 0.2, h: b.h } : b.side === 2 ? { x: b.x, y: 0, w: b.w, h: 0.2 } : { x: SIZE - 0.2, y: b.y, w: 0.2, h: b.h };
            return (
              <G key={i}>
                <Rect x={b.x} y={b.y} width={b.w} height={b.h} fill={i === here ? '#FFF6D6' : C.ivory} stroke="#66756B" strokeWidth={0.03} />
                {sp.kind === 'street' && <Rect x={strip.x} y={strip.y} width={strip.w} height={strip.h} fill={HUE[sp.group]} stroke="#66756B" strokeWidth={0.03} />}
                {d && <Rect x={owned.x} y={owned.y} width={owned.w} height={owned.h} fill={SEAT[d.owner]} opacity={d.mortgaged ? 0.35 : 1} />}
                {d?.houses > 0 && Array.from({ length: d.houses === 5 ? 1 : d.houses }, (_, k) => <Rect key={k} x={strip.x + (strip.w > strip.h ? 0.06 + k * 0.23 : 0.06)} y={strip.y + (strip.w > strip.h ? 0.06 : 0.06 + k * 0.23)} width={d.houses === 5 ? 0.42 : 0.18} height={0.2} fill={d.houses === 5 ? '#7E1F1A' : '#0F4A2B'} stroke="#fff" strokeWidth={0.03} />)}
                {MARK[sp.kind] && <SvgText x={cx} y={cy + (corner ? 0.1 : 0.12)} fontSize={sp.kind === 'gotojail' ? 0.24 : corner ? 0.36 : MARK[sp.kind]!.length === 1 ? 0.6 : 0.34} fontWeight="700" textAnchor="middle" fill="#2B4237">{MARK[sp.kind]}</SvgText>}
                {sp.kind === 'street' && !d && <SvgText x={cx + (b.side === 1 ? -0.16 : b.side === 3 ? 0.16 : 0)} y={cy + (b.side === 0 ? 0.24 : b.side === 2 ? -0.02 : 0.1)} fontSize={0.34} textAnchor="middle" fill="#2B4237">{sp.price}</SvgText>}
              </G>
            );
          })}
          {view.pos.map((p: number, i: number) => {
            if (view.out[i]) return null;
            const b = box(p), n = [0, 1, 2, 3].filter((k) => k < i && !view.out[k] && view.pos[k] === p).length;
            const x = b.x + b.w / 2 + ((n % 2) - 0.5) * 0.44, y = b.y + b.h / 2 + ((n >> 1) - 0.5) * 0.44 + 0.2;
            return <G key={i}><Circle cx={x} cy={y} r={0.29} fill={SEAT[i]} stroke={i === view.turn ? '#111' : '#fff'} strokeWidth={0.08} />{view.jail[i] >= 0 && <Path d={`M${x - 0.12} ${y - 0.2}v.4M${x + 0.12} ${y - 0.2}v.4`} stroke="#fff" strokeWidth={0.06} />}</G>;
          })}
        </Svg>
        {SPACES.map((sp, i) => { const b = box(i); return <Pressable key={i} accessibilityRole="button" accessibilityLabel={`${sp.name}${view.deeds[i] ? `, owned by ${names[view.deeds[i].owner]}` : ''}`} onPress={() => setOpen(i)} style={{ position: 'absolute', left: b.x * u, top: b.y * u, width: b.w * u, height: b.h * u }} />; })}
        <View style={{ position: 'absolute', left: K * u + 8, top: K * u + 8, right: K * u + 8, bottom: K * u + 8, gap: 6, justifyContent: 'space-between' }} pointerEvents="none">
          <Row style={{ justifyContent: 'space-between' }}>
            <T size={13} bold color="#2B4237">Round {view.round} of {view.maxRounds}</T>
            <Row gap={5}>{(view.dice ?? [null, null]).map((n: number | null, i: number) => <Die key={i} n={n} size={Math.min(38, width * 0.09)} />)}</Row>
          </Row>
          <View style={{ gap: 3 }}>{view.log.slice(-5).map((l: string, i: number, a: string[]) => <T key={`${view.log.length}-${i}`} size={12.5} color={i === a.length - 1 ? C.ink : '#55665B'} bold={i === a.length - 1} lines={2}>{text(l)}</T>)}</View>
        </View>
      </View>

      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {names.map((n, i) => <Row key={i} gap={6} style={{ backgroundColor: C.surface, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, opacity: view.out[i] ? 0.4 : 1 }}><View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: SEAT[i] }} /><T size={13} lines={1} style={{ maxWidth: 90 }}>{n}</T><T size={14} bold>{view.out[i] ? 'Out' : coins(view.cash[i])}</T></Row>)}
      </Row>

      {view.trade && <TradeCard trade={view.trade} names={names} mine={view.trade.to === seat} act={act} />}
      {debt && <Card style={{ borderWidth: 1, borderColor: C.error }}><T bold>{myDebt ? 'You owe' : `${names[debt.seat]} owes`} {coins(debt.amount)} to {debt.to === null ? 'the bank' : names[debt.to]}</T>
        {myDebt && <><T muted size={14}>You have {coins(view.cash[seat!])}. Tap your properties to sell buildings or mortgage, then pay.</T><Row><Button style={{ flex: 1 }} title="Pay" disabled={view.cash[seat!] < debt.amount} onPress={() => act('settle')} /><Button style={{ flex: 1 }} kind="danger" title="Go bankrupt" onPress={() => act('bankrupt')} /></Row></>}</Card>}
      {view.auction && !debt && <Auction view={view} names={names} mine={myTurn} cash={seat === null ? 0 : view.cash[seat]} act={act} />}
      {free && view.phase === 'roll' && <Row><Button style={{ flex: 1 }} title={view.jail[seat!] >= 0 ? 'Roll for doubles' : 'Roll dice'} onPress={() => act('roll')} />
        {view.jail[seat!] >= 0 && <Button kind="quiet" title="Pay 50" disabled={view.cash[seat!] < 50} onPress={() => act('pay_jail')} />}{view.jail[seat!] >= 0 && view.jailCards[seat!].length > 0 && <Button kind="quiet" title="Use card" onPress={() => act('use_card')} />}</Row>}
      {free && view.phase === 'buy' && <Card><T bold>{SPACES[here].name} is for sale</T><Row><Button style={{ flex: 1 }} title={`Buy for ${spacePrice(here)}`} disabled={view.cash[seat!] < spacePrice(here)} onPress={() => act('buy')} /><Button style={{ flex: 1 }} kind="quiet" title="Auction it" onPress={() => act('decline')} /></Row></Card>}
      {free && view.phase === 'act' && <Button title={view.again ? 'Doubles: roll again' : 'End turn'} onPress={() => act('end')} />}
      {free && view.phase !== 'buy' && <Button small kind="quiet" title="Offer a trade" disabled={view.tradesThisTurn >= 3} onPress={() => setTrading(true)} />}
      {seat !== null && <Holdings view={view} seat={seat} onOpen={setOpen} />}

      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open === null ? '' : SPACES[open].name}>{open !== null && <Deed i={open} view={view} names={names} act={act} />}</Sheet>
      {trading && seat !== null && <TradeSheet view={view} seat={seat} names={names} onClose={() => setTrading(false)} act={act} />}
    </View>
  );
}
type Act = (type: string, extra?: object) => Promise<boolean>;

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
    {sp.kind === 'street' && <View style={{ height: 10, borderRadius: 5, backgroundColor: HUE[sp.group] }} />}
    {'price' in sp && line('Owner', d ? names[d.owner] : 'For sale')}
    {'price' in sp && line('Price', sp.price)}
    {sp.kind === 'street' && <>{['Rent', '1 house', '2 houses', '3 houses', '4 houses', 'Hotel'].map((l, k) => line(l, sp.rent[k]))}{line('Each building costs', sp.house)}<T muted size={13}>Base rent doubles when one player owns all {groupProps(i).length} in the group.</T></>}
    {sp.kind === 'station' && <T muted>Rent is 25, 50, 100 or 200 for one to four stations.</T>}
    {sp.kind === 'utility' && <T muted>Rent is 4 times the roll, or 10 times when both utilities have one owner.</T>}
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
