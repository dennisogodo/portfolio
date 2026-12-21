import { clone, isInt, lastStanding, nextSeat, RuleError, shuffle, type Ctx, type Engine, type GameResult } from './types';

export type Shape = 'circle' | 'triangle' | 'cross' | 'square' | 'star' | 'whot';
export const SHAPES: Shape[] = ['circle', 'triangle', 'cross', 'square', 'star'];
export interface WhotCard { id: number; shape: Shape; n: number }

const NUMBERS: Record<string, number[]> = {
  circle: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14],
  triangle: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14],
  cross: [1, 2, 3, 5, 7, 10, 11, 13, 14],
  square: [1, 2, 3, 5, 7, 10, 11, 13, 14],
  star: [1, 2, 3, 4, 5, 7, 8],
};
/** The 54-card Nigerian deck. Card id is its index. */
export const WHOT_DECK: WhotCard[] = [
  ...SHAPES.flatMap((shape) => NUMBERS[shape].map((n) => ({ shape, n }))),
  ...Array.from({ length: 5 }, () => ({ shape: 'whot' as Shape, n: 20 })),
].map((c, id) => ({ id, ...c }));

export interface WhotState {
  hands: number[][];
  market: number[]; // top is the last element
  pile: number[];
  called: Shape | null;
  /** Penalty the current player faces: draw `count`, or answer with the same number. */
  pending: { n: 2 | 5; count: number } | null;
  turn: number;
  out: boolean[];
  last: { seat: number; note: string } | null;
  result: GameResult | null;
}
export type WhotMove = { type: 'play'; card: number; shape?: Shape } | { type: 'draw' };

const top = (s: WhotState) => WHOT_DECK[s.pile[s.pile.length - 1]];
/** End-of-market count: face value, stars count double, Whot counts 20. */
export const whotPoints = (hand: number[]) =>
  hand.reduce((a, id) => a + WHOT_DECK[id].n * (WHOT_DECK[id].shape === 'star' ? 2 : 1), 0);

export function whotPlayable(s: WhotState, seat: number): number[] {
  const t = top(s);
  return s.hands[seat].filter((id) => {
    const c = WHOT_DECK[id];
    if (s.pending) return c.n === s.pending.n;
    if (c.shape === 'whot') return true;
    if (s.called) return c.shape === s.called;
    return c.shape === t.shape || c.n === t.n;
  });
}

function take(s: WhotState, seat: number, n: number) {
  for (let i = 0; i < n && s.market.length; i++) s.hands[seat].push(s.market.pop()!);
}
function checkMarket(s: WhotState) {
  if (s.result || s.market.length) return;
  const pts = s.hands.map((h, i) => (s.out[i] ? Infinity : whotPoints(h)));
  const best = Math.min(...pts);
  const winners = pts.flatMap((p, i) => (p === best ? [i] : []));
  const draw = winners.length === s.hands.length;
  s.result = { winners: draw ? [] : winners, draw, reason: 'Market finished: lowest hand wins' };
}

export const whot: Engine<WhotState, WhotMove> = {
  id: 'whot',
  minPlayers: 2,
  maxPlayers: 4,
  clock: 'turn',
  init(n, ctx, opt = {}) {
    const size = isInt(opt.handSize, 3, 8) ? opt.handSize : 5;
    const market = shuffle(WHOT_DECK.map((c) => c.id), ctx.rand);
    const hands = Array.from({ length: n }, () => market.splice(-size));
    // The call card must be an ordinary number so nobody is penalised before playing.
    let i = market.length - 1;
    while ([1, 2, 5, 8, 14, 20].includes(WHOT_DECK[market[i]].n)) i--;
    const pile = market.splice(i, 1);
    return { hands, market, pile, called: null, pending: null, turn: ctx.rand(n), out: Array(n).fill(false), last: null, result: null };
  },
  actors: (s) => (s.result ? [] : [s.turn]),
  apply(prev, seat, move) {
    const s = clone(prev);
    if (s.turn !== seat) throw new RuleError('It is not your turn');
    if (move.type === 'draw') {
      const n = s.pending?.count ?? 1;
      take(s, seat, n);
      s.last = { seat, note: n > 1 ? `Picked ${n}` : 'Went to market' };
      s.pending = null;
      s.turn = nextSeat(seat, s.out);
      checkMarket(s);
      return s;
    }
    if (move.type !== 'play') throw new RuleError('Unknown move');
    if (!s.hands[seat].includes(move.card)) throw new RuleError('You do not hold that card');
    if (!whotPlayable(s, seat).includes(move.card)) {
      throw new RuleError(s.pending ? `Play a ${s.pending.n} or pick ${s.pending.count}` : 'That card does not match');
    }
    const c = WHOT_DECK[move.card];
    if (c.shape === 'whot' && !SHAPES.includes(move.shape as Shape)) throw new RuleError('Choose the shape you need');
    s.hands[seat] = s.hands[seat].filter((x) => x !== move.card);
    s.pile.push(move.card);
    s.called = c.shape === 'whot' ? move.shape! : null;
    s.last = { seat, note: '' };
    if (!s.hands[seat].length) {
      s.result = { winners: [seat], draw: false, reason: 'Check up! All cards played' };
      return s;
    }
    let next = nextSeat(seat, s.out);
    if (c.n === 1) { next = seat; s.last.note = 'Hold on'; }
    else if (c.n === 2 || c.n === 5) {
      const add = c.n === 2 ? 2 : 3;
      s.pending = { n: c.n, count: (s.pending?.count ?? 0) + add };
      s.last.note = `Pick ${s.pending.count}`;
    } else if (c.n === 8) { next = nextSeat(next, s.out); s.last.note = 'Suspension'; }
    else if (c.n === 14) {
      s.hands.forEach((_, i) => { if (i !== seat && !s.out[i]) take(s, i, 1); });
      next = seat;
      s.last.note = 'General market';
    } else if (c.n === 20) s.last.note = `Needs ${s.called}`;
    s.turn = next;
    checkMarket(s);
    return s;
  },
  timeout(s, seat, ctx) { return this.apply(s, seat, { type: 'draw' }, ctx); },
  eliminate(prev, seat, ctx: Ctx) {
    const s = clone(prev);
    s.out[seat] = true;
    s.market = shuffle([...s.market, ...s.hands[seat]], ctx.rand);
    s.hands[seat] = [];
    const w = lastStanding(s.out);
    if (w !== null) s.result = { winners: [w], draw: false, reason: 'All opponents left' };
    else if (s.turn === seat) { s.turn = nextSeat(seat, s.out); s.pending = null; }
    return s;
  },
  result: (s) => s.result,
  /** Cards left, fewer is better. */
  scores: (s) => s.hands.map((h) => h.length),
  view(s, seat) {
    return {
      hand: seat === null ? [] : s.hands[seat],
      counts: s.hands.map((h) => h.length),
      marketCount: s.market.length,
      top: s.pile[s.pile.length - 1],
      pileCount: s.pile.length,
      called: s.called, pending: s.pending, turn: s.turn, out: s.out, last: s.last,
      playable: seat === s.turn && !s.result ? whotPlayable(s, seat) : [],
      // Hands are only revealed once the game is over.
      reveal: s.result ? s.hands : null,
    };
  },
};
