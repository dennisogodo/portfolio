import { clone, isInt, lastStanding, nextSeat, RuleError, type Engine, type GameResult } from './types';

/**
 * Token progress: -1 in the yard, 0..50 on the shared 52-square track,
 * 51..55 in the home column, 56 finished.
 */
export const LUDO_HOME = 56;
export const LUDO_STARTS = [0, 13, 26, 39];
/** Start squares and star squares: no captures here. */
export const LUDO_SAFE = [0, 8, 13, 21, 26, 34, 39, 47];

export interface LudoState {
  /** Board colour (0..3) for each seat. Two players sit opposite each other. */
  colors: number[];
  tokens: number[][];
  out: boolean[];
  turn: number;
  phase: 'roll' | 'move';
  die: number | null;
  sixes: number;
  toWin: number;
  last: { seat: number; die: number; note: string } | null;
  result: GameResult | null;
}
export type LudoMove = { type: 'roll' } | { type: 'move'; token: number };

export const ludoSquare = (color: number, progress: number) => (LUDO_STARTS[color] + progress) % 52;

export function ludoLegal(s: LudoState): number[] {
  if (s.phase !== 'move' || s.die === null) return [];
  return s.tokens[s.turn].flatMap((p, i) =>
    p === LUDO_HOME ? [] : p === -1 ? (s.die === 6 ? [i] : []) : p + s.die! <= LUDO_HOME ? [i] : [],
  );
}

function pass(s: LudoState) {
  s.turn = nextSeat(s.turn, s.out);
  s.phase = 'roll';
  s.die = null;
  s.sixes = 0;
}

export const ludo: Engine<LudoState, LudoMove> = {
  id: 'ludo',
  minPlayers: 2,
  maxPlayers: 4,
  clock: 'turn',
  init(n, ctx, opt = {}) {
    return {
      colors: n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3],
      tokens: Array.from({ length: n }, () => [-1, -1, -1, -1]),
      out: Array(n).fill(false),
      turn: ctx.rand(n),
      phase: 'roll', die: null, sixes: 0,
      toWin: isInt(opt.tokensToWin, 1, 4) ? opt.tokensToWin : 4,
      last: null, result: null,
    };
  },
  actors: (s) => (s.result ? [] : [s.turn]),
  apply(prev, seat, move, ctx) {
    const s = clone(prev);
    if (s.turn !== seat) throw new RuleError('It is not your turn');
    if (move.type === 'roll') {
      if (s.phase !== 'roll') throw new RuleError('Move a token first');
      const die = ctx.rand(6) + 1;
      s.die = die;
      s.last = { seat, die, note: '' };
      s.sixes = die === 6 ? s.sixes + 1 : 0;
      if (s.sixes === 3) {
        s.last.note = 'Three sixes in a row: turn lost';
        pass(s);
        return s;
      }
      s.phase = 'move';
      if (!ludoLegal(s).length) {
        s.last.note = 'No move available';
        // A six with nothing to move still earns the extra roll.
        if (die === 6) { s.phase = 'roll'; s.die = null; } else pass(s);
      }
      return s;
    }
    if (move.type !== 'move') throw new RuleError('Unknown move');
    if (s.phase !== 'move') throw new RuleError('Roll the die first');
    if (!isInt(move.token, 0, 3) || !ludoLegal(s).includes(move.token)) throw new RuleError('That token cannot move');
    const die = s.die!;
    const mine = s.tokens[seat];
    mine[move.token] = mine[move.token] === -1 ? 0 : mine[move.token] + die;
    const p = mine[move.token];
    let again = die === 6;
    if (p <= 50) {
      const sq = ludoSquare(s.colors[seat], p);
      if (!LUDO_SAFE.includes(sq)) {
        s.tokens.forEach((ts, other) => {
          if (other === seat || s.out[other]) return;
          ts.forEach((q, i) => {
            if (q >= 0 && q <= 50 && ludoSquare(s.colors[other], q) === sq) {
              ts[i] = -1;
              again = true;
              s.last = { seat, die, note: 'Captured a token' };
            }
          });
        });
      }
    } else if (p === LUDO_HOME) {
      again = true;
      s.last = { seat, die, note: 'Token home' };
      if (mine.filter((t) => t === LUDO_HOME).length >= s.toWin) {
        s.result = { winners: [seat], draw: false, reason: 'All tokens home' };
        return s;
      }
    }
    if (again) { s.phase = 'roll'; s.die = null; } else pass(s);
    return s;
  },
  timeout(s, seat, ctx) {
    if (s.phase === 'roll') return this.apply(s, seat, { type: 'roll' }, ctx);
    const best = ludoLegal(s).sort((a, b) => s.tokens[seat][b] - s.tokens[seat][a])[0];
    return this.apply(s, seat, { type: 'move', token: best }, ctx);
  },
  eliminate(prev, seat) {
    const s = clone(prev);
    s.out[seat] = true;
    s.tokens[seat] = [-1, -1, -1, -1];
    const w = lastStanding(s.out);
    if (w !== null) s.result = { winners: [w], draw: false, reason: 'All opponents left' };
    else if (s.turn === seat) pass(s);
    return s;
  },
  result: (s) => s.result,
  scores: (s) => s.tokens.map((t) => t.filter((p) => p === LUDO_HOME).length),
  view: (s, seat) => ({ ...s, legal: seat === s.turn && !s.result ? ludoLegal(s) : [] }),
};
