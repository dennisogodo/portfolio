import { byScore, clone, isInt, lastStanding, nextSeat, RuleError, shuffle, type Ctx, type Engine, type GameResult } from './types';
import { COMMUNITY, FORTUNE, SPACES, type Card } from './monopoly-data';

export interface Deed { owner: number; houses: number; mortgaged: boolean } // houses 5 = hotel
export interface TradeSide { cash: number; props: number[]; jailCards: number }
export interface Trade { from: number; to: number; give: TradeSide; get: TradeSide }

export interface MonopolyState {
  cash: number[];
  pos: number[];
  /** -1 free, otherwise failed attempts to leave jail. */
  jail: number[];
  /** Jail cards held, as the deck each came from so it can be returned. */
  jailCards: ('fortune' | 'community')[][];
  out: boolean[];
  deeds: Record<number, Deed>;
  turn: number;
  phase: 'roll' | 'buy' | 'auction' | 'act';
  dice: [number, number] | null;
  doubles: number;
  again: boolean;
  auction: { prop: number; bid: number; leader: number | null; bidder: number; active: boolean[] } | null;
  /** Unpaid charges, settled in order. `to` null is the bank. The head debtor must raise cash. */
  debts: { seat: number; to: number | null; amount: number }[];
  trade: Trade | null;
  tradesThisTurn: number;
  fortune: number[];
  community: number[];
  round: number;
  maxRounds: number;
  starter: number;
  log: string[];
  result: GameResult | null;
}
export type MonopolyMove =
  | { type: 'roll' | 'buy' | 'decline' | 'pass' | 'end' | 'pay_jail' | 'use_card' | 'settle' | 'bankrupt' | 'accept' | 'reject' }
  | { type: 'bid'; amount: number }
  | { type: 'build' | 'sell' | 'mortgage' | 'unmortgage'; prop: number }
  | { type: 'trade'; to: number; give: TradeSide; get: TradeSide };

const HOUSES = 32, HOTELS = 12, JAIL = 10, FINE = 50, SALARY = 200;

export const spacePrice = (i: number) => { const s = SPACES[i]; return 'price' in s ? s.price : 0; };
const groupOf = (i: number) => { const s = SPACES[i]; return s.kind === 'street' ? s.group : null; };
export const groupProps = (i: number) => SPACES.flatMap((_, j) => (groupOf(j) && groupOf(j) === groupOf(i) ? [j] : []));
const ownedOf = (s: MonopolyState, seat: number) => Object.keys(s.deeds).map(Number).filter((i) => s.deeds[i].owner === seat);
const ownsGroup = (s: MonopolyState, i: number, seat: number) => groupProps(i).every((j) => s.deeds[j]?.owner === seat);
const houseCost = (i: number) => { const s = SPACES[i]; return s.kind === 'street' ? s.house : 0; };
const say = (s: MonopolyState, seat: number | null, text: string) => {
  s.log.push(seat === null ? text : `{${seat}} ${text}`);
  if (s.log.length > 40) s.log.shift();
};
const supply = (s: MonopolyState) => {
  const d = Object.values(s.deeds);
  return {
    houses: HOUSES - d.reduce((a, x) => a + (x.houses < 5 ? x.houses : 0), 0),
    hotels: HOTELS - d.filter((x) => x.houses === 5).length,
  };
};

export function netWorth(s: MonopolyState, seat: number): number {
  if (s.out[seat]) return 0;
  return s.cash[seat] + ownedOf(s, seat).reduce((a, i) => {
    const d = s.deeds[i];
    return a + (d.mortgaged ? spacePrice(i) / 2 : spacePrice(i)) + d.houses * houseCost(i);
  }, 0);
}

export function rentFor(s: MonopolyState, i: number, roll: number): number {
  const d = s.deeds[i], sp = SPACES[i];
  if (!d || d.mortgaged) return 0;
  if (sp.kind === 'street') return d.houses ? sp.rent[d.houses] : sp.rent[0] * (ownsGroup(s, i, d.owner) ? 2 : 1);
  const same = ownedOf(s, d.owner).filter((j) => SPACES[j].kind === sp.kind).length;
  return sp.kind === 'station' ? 25 * 2 ** (same - 1) : roll * (same === 2 ? 10 : 4);
}

/** Charge a seat. Paid at once if possible, otherwise queued as a debt. */
function charge(s: MonopolyState, seat: number, to: number | null, amount: number) {
  if (amount <= 0) return;
  s.debts.push({ seat, to, amount });
  settle(s);
}
function settle(s: MonopolyState) {
  while (s.debts.length && s.cash[s.debts[0].seat] >= s.debts[0].amount) {
    const d = s.debts.shift()!;
    s.cash[d.seat] -= d.amount;
    if (d.to !== null) s.cash[d.to] += d.amount;
  }
}
function toJail(s: MonopolyState, seat: number) {
  s.pos[seat] = JAIL;
  s.jail[seat] = 0;
  s.again = false;
  s.phase = 'act';
  say(s, seat, 'went to jail');
}
function moveTo(s: MonopolyState, seat: number, to: number, ctx: Ctx, special?: 'station' | 'utility') {
  if (to < s.pos[seat]) { s.cash[seat] += SALARY; say(s, seat, `passed Start and collected ${SALARY}`); }
  s.pos[seat] = to;
  land(s, seat, ctx, special);
}
function land(s: MonopolyState, seat: number, ctx: Ctx, special?: 'station' | 'utility') {
  const i = s.pos[seat], sp = SPACES[i];
  s.phase = 'act';
  if (sp.kind === 'gotojail') return toJail(s, seat);
  if (sp.kind === 'tax') { say(s, seat, `paid ${sp.name} of ${sp.amount}`); return charge(s, seat, null, sp.amount); }
  if (sp.kind === 'fortune' || sp.kind === 'community') return drawCard(s, seat, sp.kind, ctx);
  if (!('price' in sp)) return;
  const d = s.deeds[i];
  if (!d) { s.phase = 'buy'; return; }
  if (d.owner === seat || d.mortgaged) return;
  const roll = s.dice![0] + s.dice![1];
  const rent = special === 'utility' ? roll * 10 : rentFor(s, i, roll) * (special === 'station' ? 2 : 1);
  say(s, seat, `owes {${d.owner}} ${rent} rent for ${sp.name}`);
  charge(s, seat, d.owner, rent);
}
function drawCard(s: MonopolyState, seat: number, deck: 'fortune' | 'community', ctx: Ctx) {
  const cards: Card[] = deck === 'fortune' ? FORTUNE : COMMUNITY;
  const id = s[deck].shift()!;
  const card = cards[id];
  if (card.do !== 'free') s[deck].push(id);
  say(s, seat, `drew: ${card.text}`);
  switch (card.do) {
    case 'cash': card.amount > 0 ? (s.cash[seat] += card.amount) : charge(s, seat, null, -card.amount); break;
    case 'go': moveTo(s, seat, card.to, ctx); break;
    case 'back': s.pos[seat] -= card.by; land(s, seat, ctx); break;
    case 'nearest': {
      let to = s.pos[seat];
      do to = (to + 1) % 40; while (SPACES[to].kind !== card.what);
      moveTo(s, seat, to, ctx, card.what);
      break;
    }
    case 'jail': toJail(s, seat); break;
    case 'free': s.jailCards[seat].push(deck); break;
    case 'repairs': charge(s, seat, null, ownedOf(s, seat).reduce((a, i) => {
      const h = s.deeds[i].houses;
      return a + (h === 5 ? card.hotel : h * card.house);
    }, 0)); break;
    case 'each': s.out.forEach((o, other) => {
      if (o || other === seat) return;
      card.amount > 0 ? charge(s, other, seat, card.amount) : charge(s, seat, other, -card.amount);
    });
  }
}
function returnJailCard(s: MonopolyState, deck: 'fortune' | 'community') {
  const cards = deck === 'fortune' ? FORTUNE : COMMUNITY;
  s[deck].push(cards.findIndex((c) => c.do === 'free'));
}

function endTurn(s: MonopolyState) {
  s.trade = null;
  s.tradesThisTurn = 0;
  s.phase = 'roll';
  s.dice = null;
  if (s.again && !s.out[s.turn]) { s.again = false; return; }
  s.again = false;
  s.doubles = 0;
  const from = s.turn, n = s.out.length;
  s.turn = nextSeat(from, s.out);
  // A round is complete whenever play passes the starting seat.
  const step = (s.turn - from + n) % n || n;
  const toStarter = (s.starter - from + n) % n || n;
  if (step >= toStarter && ++s.round > s.maxRounds) {
    const worth = s.out.map((_, i) => Math.floor(netWorth(s, i)));
    s.result = byScore(worth, s.out, `Round limit reached: highest net worth wins`);
  }
}

function award(s: MonopolyState) {
  const a = s.auction!;
  if (a.leader !== null) {
    s.cash[a.leader] -= a.bid;
    s.deeds[a.prop] = { owner: a.leader, houses: 0, mortgaged: false };
    say(s, a.leader, `won ${SPACES[a.prop].name} at auction for ${a.bid}`);
  } else say(s, null, `${SPACES[a.prop].name} was not sold`);
  s.auction = null;
  s.phase = 'act';
}
function auctionNext(s: MonopolyState) {
  const a = s.auction!;
  const n = s.out.length;
  const left = a.active.filter(Boolean).length;
  if (left === 0 || (left === 1 && a.leader !== null && a.active[a.leader])) return award(s);
  let b = a.bidder;
  do b = (b + 1) % n; while (!a.active[b] || (b === a.leader && left > 1));
  a.bidder = b;
}

function canSell(s: MonopolyState, seat: number, i: number): string | null {
  const d = s.deeds[i];
  if (!d || d.owner !== seat || !d.houses) return 'You have no building there';
  if (groupProps(i).some((j) => s.deeds[j].houses > d.houses)) return 'Sell evenly across the colour group';
  if (d.houses === 5 && supply(s).houses < 4) return 'Not enough houses in the bank to replace the hotel';
  return null;
}
function canMortgage(s: MonopolyState, seat: number, i: number): string | null {
  const d = s.deeds[i];
  if (!d || d.owner !== seat || d.mortgaged) return 'You cannot mortgage that';
  if (groupProps(i).some((j) => s.deeds[j]?.houses)) return 'Sell the buildings in this group first';
  return null;
}
function canBuild(s: MonopolyState, seat: number, i: number): string | null {
  const d = s.deeds[i];
  if (!d || d.owner !== seat || SPACES[i].kind !== 'street') return 'You cannot build there';
  if (!ownsGroup(s, i, seat)) return 'You need the whole colour group';
  const g = groupProps(i);
  if (g.some((j) => s.deeds[j].mortgaged)) return 'Lift the mortgages in this group first';
  if (d.houses === 5) return 'There is already a hotel';
  if (g.some((j) => s.deeds[j].houses < d.houses)) return 'Build evenly across the colour group';
  if (d.houses === 4 ? !supply(s).hotels : !supply(s).houses) return 'The bank has run out of buildings';
  if (s.cash[seat] < houseCost(i)) return 'Not enough cash';
  return null;
}
function doSell(s: MonopolyState, seat: number, i: number) {
  s.deeds[i].houses--;
  s.cash[seat] += houseCost(i) / 2;
  say(s, seat, `sold a building on ${SPACES[i].name}`);
}
function doMortgage(s: MonopolyState, seat: number, i: number) {
  s.deeds[i].mortgaged = true;
  s.cash[seat] += spacePrice(i) / 2;
  say(s, seat, `mortgaged ${SPACES[i].name}`);
}
/** Whole groups can always be cleared at once, so a house shortage never traps a debtor. */
function liquidate(s: MonopolyState, seat: number, target: number) {
  for (const i of ownedOf(s, seat)) {
    if (s.cash[seat] >= target) return;
    if (!s.deeds[i].houses && !canMortgage(s, seat, i)) doMortgage(s, seat, i);
  }
  for (const i of ownedOf(s, seat)) {
    if (s.cash[seat] >= target) return;
    if (!s.deeds[i].houses) continue;
    for (const j of groupProps(i)) while (s.deeds[j].houses) doSell(s, seat, j);
    for (const j of groupProps(i)) if (s.cash[seat] < target) doMortgage(s, seat, j);
  }
}

function removePlayer(s: MonopolyState, seat: number, creditor: number | null) {
  for (const i of ownedOf(s, seat)) {
    while (s.deeds[i].houses) { s.deeds[i].houses--; s.cash[seat] += houseCost(i) / 2; }
    if (creditor === null) delete s.deeds[i];
    else s.deeds[i].owner = creditor;
  }
  if (creditor !== null) {
    s.cash[creditor] += s.cash[seat];
    s.jailCards[creditor].push(...s.jailCards[seat]);
  } else s.jailCards[seat].forEach((d) => returnJailCard(s, d));
  s.jailCards[seat] = [];
  s.cash[seat] = 0;
  s.out[seat] = true;
  s.debts = s.debts.filter((d) => d.seat !== seat).map((d) => (d.to === seat ? { ...d, to: null } : d));
  if (s.trade && (s.trade.from === seat || s.trade.to === seat)) s.trade = null;
  const w = lastStanding(s.out);
  if (w !== null) { s.result = { winners: [w], draw: false, reason: 'All opponents are out' }; return; }
  if (s.auction) {
    s.auction.active[seat] = false;
    if (s.auction.leader === seat) { s.auction.leader = null; s.auction.bid = 0; }
    if (s.auction.bidder === seat || !s.auction.active.some(Boolean)) auctionNext(s);
  }
  settle(s);
  if (s.turn === seat && !s.auction) endTurn(s);
}

function checkSide(s: MonopolyState, seat: number, side: TradeSide) {
  if (!side || !isInt(side.cash, 0, 1e6) || !isInt(side.jailCards, 0, 2) || !Array.isArray(side.props)) throw new RuleError('Invalid trade');
  if (side.cash > s.cash[seat] || side.jailCards > s.jailCards[seat].length) throw new RuleError('A player cannot cover that trade');
  if (new Set(side.props).size !== side.props.length) throw new RuleError('Invalid trade');
  for (const p of side.props) {
    if (!isInt(p, 0, 39) || s.deeds[p]?.owner !== seat) throw new RuleError('Property is not owned by that player');
    if (groupProps(p).some((j) => s.deeds[j]?.houses)) throw new RuleError('Sell the buildings in that group first');
  }
}
function transfer(s: MonopolyState, from: number, to: number, side: TradeSide) {
  s.cash[from] -= side.cash;
  s.cash[to] += side.cash;
  side.props.forEach((p) => (s.deeds[p].owner = to));
  s.jailCards[to].push(...s.jailCards[from].splice(0, side.jailCards));
}

function actors(s: MonopolyState): number[] {
  if (s.result) return [];
  if (s.debts.length) return [s.debts[0].seat];
  if (s.trade) return [s.trade.to];
  if (s.auction) return [s.auction.bidder];
  return [s.turn];
}

function rollDice(s: MonopolyState, seat: number, ctx: Ctx) {
  const d: [number, number] = [ctx.rand(6) + 1, ctx.rand(6) + 1];
  const dbl = d[0] === d[1];
  s.dice = d;
  say(s, seat, `rolled ${d[0]} and ${d[1]}`);
  if (s.jail[seat] >= 0) {
    if (dbl) s.jail[seat] = -1; // leaves jail, but no extra roll
    else if (++s.jail[seat] < 3) { s.phase = 'act'; return; }
    else {
      s.jail[seat] = -1;
      charge(s, seat, null, FINE);
    }
  } else if (dbl) {
    if (++s.doubles === 3) return toJail(s, seat);
    s.again = true;
  }
  moveTo(s, seat, (s.pos[seat] + d[0] + d[1]) % 40, ctx);
}

export const monopoly: Engine<MonopolyState, MonopolyMove> = {
  id: 'monopoly',
  minPlayers: 2,
  maxPlayers: 4,
  clock: 'turn',
  init(n, ctx, opt = {}) {
    const turn = ctx.rand(n);
    const fill = <T,>(v: T) => Array<T>(n).fill(v);
    return {
      cash: fill(1500), pos: fill(0), jail: fill(-1), jailCards: Array.from({ length: n }, () => []), out: fill(false),
      deeds: {}, turn, starter: turn, phase: 'roll', dice: null, doubles: 0, again: false, auction: null, debts: [], trade: null,
      tradesThisTurn: 0, fortune: shuffle([...FORTUNE.keys()], ctx.rand), community: shuffle([...COMMUNITY.keys()], ctx.rand),
      round: 1, maxRounds: isInt(opt.maxRounds, 5, 200) ? opt.maxRounds : 30, log: [], result: null,
    };
  },
  actors,
  apply(prev, seat, move, ctx) {
    const s = clone(prev);
    if (actors(s)[0] !== seat) throw new RuleError('It is not your turn');
    const inDebt = s.debts.length > 0;
    const free = !inDebt && !s.trade && !s.auction && s.turn === seat;
    const need = (ok: boolean) => { if (!ok) throw new RuleError('You cannot do that right now'); };
    switch (move.type) {
      case 'roll':
        need(free && s.phase === 'roll');
        rollDice(s, seat, ctx);
        break;
      case 'pay_jail':
        need(free && s.phase === 'roll' && s.jail[seat] >= 0);
        if (s.cash[seat] < FINE) throw new RuleError('Not enough cash');
        s.cash[seat] -= FINE;
        s.jail[seat] = -1;
        break;
      case 'use_card':
        need(free && s.phase === 'roll' && s.jail[seat] >= 0 && s.jailCards[seat].length > 0);
        returnJailCard(s, s.jailCards[seat].pop()!);
        s.jail[seat] = -1;
        break;
      case 'buy': {
        need(free && s.phase === 'buy');
        const i = s.pos[seat];
        if (s.cash[seat] < spacePrice(i)) throw new RuleError('Not enough cash');
        s.cash[seat] -= spacePrice(i);
        s.deeds[i] = { owner: seat, houses: 0, mortgaged: false };
        s.phase = 'act';
        say(s, seat, `bought ${SPACES[i].name} for ${spacePrice(i)}`);
        break;
      }
      case 'decline':
        need(free && s.phase === 'buy');
        s.phase = 'auction';
        s.auction = { prop: s.pos[seat], bid: 0, leader: null, bidder: seat, active: s.out.map((o) => !o) };
        say(s, null, `${SPACES[s.pos[seat]].name} goes to auction`);
        break;
      case 'bid': {
        need(!inDebt && !!s.auction);
        const a = s.auction!;
        if (!isInt(move.amount, a.bid + 1, 1e6)) throw new RuleError(`Bid more than ${a.bid}`);
        if (move.amount > s.cash[seat]) throw new RuleError('Not enough cash');
        a.bid = move.amount;
        a.leader = seat;
        auctionNext(s);
        break;
      }
      case 'pass':
        need(!inDebt && !!s.auction);
        s.auction!.active[seat] = false;
        auctionNext(s);
        break;
      case 'end':
        need(free && s.phase === 'act');
        endTurn(s);
        break;
      case 'build': {
        need(free && s.phase !== 'buy');
        const e = canBuild(s, seat, move.prop);
        if (e) throw new RuleError(e);
        s.deeds[move.prop].houses++;
        s.cash[seat] -= houseCost(move.prop);
        say(s, seat, `built on ${SPACES[move.prop].name}`);
        break;
      }
      case 'sell':
      case 'mortgage': {
        need(inDebt || free);
        const e = (move.type === 'sell' ? canSell : canMortgage)(s, seat, move.prop);
        if (e) throw new RuleError(e);
        (move.type === 'sell' ? doSell : doMortgage)(s, seat, move.prop);
        break;
      }
      case 'unmortgage': {
        need(free);
        const d = s.deeds[move.prop];
        if (!d || d.owner !== seat || !d.mortgaged) throw new RuleError('That is not mortgaged');
        const cost = Math.ceil((spacePrice(move.prop) / 2) * 1.1);
        if (s.cash[seat] < cost) throw new RuleError('Not enough cash');
        s.cash[seat] -= cost;
        d.mortgaged = false;
        break;
      }
      case 'settle':
        need(inDebt);
        if (s.cash[seat] < s.debts[0].amount) throw new RuleError(`You need ${s.debts[0].amount}. Sell or mortgage something`);
        settle(s);
        break;
      case 'bankrupt': {
        need(inDebt);
        const to = s.debts[0].to;
        say(s, seat, 'is bankrupt');
        removePlayer(s, seat, to);
        break;
      }
      case 'trade': {
        need(free && s.phase !== 'buy');
        if (!isInt(move.to, 0, s.out.length - 1) || move.to === seat || s.out[move.to]) throw new RuleError('Choose a player');
        if (s.tradesThisTurn >= 3) throw new RuleError('Three offers per turn is the limit');
        checkSide(s, seat, move.give);
        checkSide(s, move.to, move.get);
        const side = (x: TradeSide): TradeSide => ({ cash: x.cash, props: x.props, jailCards: x.jailCards });
        s.trade = { from: seat, to: move.to, give: side(move.give), get: side(move.get) };
        s.tradesThisTurn++;
        say(s, seat, `offered {${move.to}} a trade`);
        break;
      }
      case 'accept':
      case 'reject': {
        need(!inDebt && !!s.trade);
        const t = s.trade!;
        s.trade = null;
        if (move.type === 'accept') {
          transfer(s, t.from, t.to, t.give);
          transfer(s, t.to, t.from, t.get);
        }
        say(s, seat, `${move.type}ed the trade`);
        break;
      }
      default:
        throw new RuleError('Unknown move');
    }
    return s;
  },
  timeout(prev, seat, ctx) {
    const s = clone(prev);
    if (s.debts.length) {
      liquidate(s, seat, s.debts[0].amount);
      return this.apply(s, seat, { type: s.cash[seat] >= s.debts[0].amount ? 'settle' : 'bankrupt' }, ctx);
    }
    if (s.trade) return this.apply(s, seat, { type: 'reject' }, ctx);
    if (s.auction) return this.apply(s, seat, { type: 'pass' }, ctx);
    const next = { roll: 'roll', buy: 'decline', act: 'end', auction: 'pass' } as const;
    return this.apply(s, seat, { type: next[s.phase] }, ctx);
  },
  eliminate(prev, seat) {
    const s = clone(prev);
    say(s, seat, 'left the game');
    removePlayer(s, seat, null);
    return s;
  },
  result: (s) => s.result,
  scores: (s) => s.out.map((_, i) => Math.floor(netWorth(s, i))),
  view(s, seat) {
    // Deck order is hidden; everything else in Monopoly is public.
    const { fortune, community, ...open } = s;
    const mine = seat !== null && !s.result ? ownedOf(s, seat) : [];
    const myMove = seat !== null && actors(s)[0] === seat;
    return {
      ...open,
      actor: actors(s)[0] ?? null,
      can: {
        build: myMove ? mine.filter((i) => !canBuild(s, seat!, i)) : [],
        sell: myMove ? mine.filter((i) => !canSell(s, seat!, i)) : [],
        mortgage: myMove ? mine.filter((i) => !canMortgage(s, seat!, i)) : [],
        unmortgage: myMove ? mine.filter((i) => s.deeds[i].mortgaged) : [],
      },
    };
  },
};
