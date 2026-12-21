import { clone, isInt, RuleError, type Engine, type GameResult } from './types';

/**
 * Pits 0-5 belong to seat 0, 6-11 to seat 1; sowing runs in increasing order (counter-clockwise).
 * capture: single lap; last seed making 2 or 3 in an opponent's pit captures, chaining backwards. (default)
 * relay:   multi-lap sowing; ending in an empty pit on your own side captures the pit opposite.
 */
export interface AyoState {
  pits: number[];
  store: [number, number];
  turn: number;
  variant: 'capture' | 'relay';
  quiet: number;
  last: { seat: number; pit: number; end: number; captured: number } | null;
  result: GameResult | null;
}
export type AyoMove = { type: 'sow'; pit: number };

const QUIET_LIMIT = 100; // turns without a capture
const own = (seat: number) => (seat === 0 ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11]);
const sum = (s: AyoState, seat: number) => own(seat).reduce((a, p) => a + s.pits[p], 0);

function sow(s: AyoState, seat: number, pit: number) {
  const pits = s.pits.slice();
  let at = pit;
  let hand = pits[pit];
  pits[pit] = 0;
  let captured = 0;
  const lap = () => {
    while (hand > 0) {
      at = (at + 1) % 12;
      if (at === pit) continue; // the starting pit is always skipped
      pits[at]++;
      hand--;
    }
  };
  lap();
  if (s.variant === 'relay') {
    for (let i = 0; i < 300 && pits[at] > 1; i++) {
      hand = pits[at];
      pits[at] = 0;
      lap();
    }
    if (pits[at] === 1 && own(seat).includes(at) && pits[11 - at] > 0) {
      captured = pits[11 - at] + 1;
      pits[11 - at] = 0;
      pits[at] = 0;
    }
  } else {
    const theirs = own(1 - seat);
    const take: number[] = [];
    for (let p = at; theirs.includes(p) && (pits[p] === 2 || pits[p] === 3); p--) take.push(p);
    const total = take.reduce((a, p) => a + pits[p], 0);
    // Capturing every seed the opponent has is not allowed: the move stands, nothing is captured.
    if (total && total < theirs.reduce((a, p) => a + pits[p], 0)) {
      captured = total;
      take.forEach((p) => (pits[p] = 0));
    }
  }
  return { pits, end: at, captured };
}

export function ayoLegal(s: AyoState, seat = s.turn): number[] {
  const moves = own(seat).filter((p) => s.pits[p] > 0);
  if (sum(s, 1 - seat) > 0) return moves;
  // The opponent has no seeds: you must feed them if you can.
  return moves.filter((p) => own(1 - seat).some((q) => sow(s, seat, p).pits[q] > 0));
}

function finish(s: AyoState, reason: string) {
  for (const seat of [0, 1]) {
    s.store[seat] += sum(s, seat);
    own(seat).forEach((p) => (s.pits[p] = 0));
  }
  const [a, b] = s.store;
  s.result = a === b ? { winners: [], draw: true, reason: 'Seeds shared equally' } : { winners: [a > b ? 0 : 1], draw: false, reason };
}

export const ayo: Engine<AyoState, AyoMove> = {
  id: 'ayo',
  minPlayers: 2,
  maxPlayers: 2,
  clock: 'turn',
  init: (_n, ctx, opt = {}) => ({
    pits: Array(12).fill(4),
    store: [0, 0],
    turn: ctx.rand(2),
    variant: opt.variant === 'relay' ? 'relay' : 'capture',
    quiet: 0, last: null, result: null,
  }),
  actors: (s) => (s.result ? [] : [s.turn]),
  apply(prev, seat, move) {
    const s = clone(prev);
    if (s.turn !== seat) throw new RuleError('It is not your turn');
    if (move.type !== 'sow' || !isInt(move.pit, 0, 11) || !own(seat).includes(move.pit)) throw new RuleError('Choose one of your own pits');
    if (!s.pits[move.pit]) throw new RuleError('That pit is empty');
    if (!ayoLegal(s).includes(move.pit)) throw new RuleError('You must leave your opponent some seeds');
    const r = sow(s, seat, move.pit);
    s.pits = r.pits;
    s.store[seat] += r.captured;
    s.last = { seat, pit: move.pit, end: r.end, captured: r.captured };
    s.quiet = r.captured ? 0 : s.quiet + 1;
    s.turn = 1 - seat;
    if (s.store[seat] > 24) s.result = { winners: [seat], draw: false, reason: 'Captured more than half the seeds' };
    else if (s.store[0] === 24 && s.store[1] === 24) finish(s, '');
    else if (!ayoLegal(s).length) finish(s, 'No moves left: most seeds wins');
    else if (s.quiet >= QUIET_LIMIT) finish(s, 'No captures for 100 turns: most seeds wins');
    return s;
  },
  timeout(s, seat, ctx) {
    const l = ayoLegal(s);
    return this.apply(s, seat, { type: 'sow', pit: l[ctx.rand(l.length)] }, ctx);
  },
  eliminate(prev, seat) {
    const s = clone(prev);
    s.result = { winners: [1 - seat], draw: false, reason: 'Opponent left the game' };
    return s;
  },
  result: (s) => s.result,
  scores: (s) => [...s.store],
  view: (s, seat) => ({ ...s, legal: seat === s.turn && !s.result ? ayoLegal(s) : [] }),
};
