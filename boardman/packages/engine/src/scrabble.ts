import { byScore, clone, isInt, lastStanding, nextSeat, RuleError, shuffle, type Engine, type GameResult } from './types';

export const TILE_VALUES: Record<string, number> = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1, M: 3, N: 1, O: 1, P: 3, Q: 10,
  R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10, _: 0,
};
const COUNTS: Record<string, number> = {
  A: 9, B: 2, C: 2, D: 4, E: 12, F: 2, G: 3, H: 2, I: 9, J: 1, K: 1, L: 4, M: 2, N: 6, O: 8, P: 2, Q: 1,
  R: 6, S: 4, T: 6, U: 4, V: 2, W: 2, X: 1, Y: 2, Z: 1, _: 2,
};
// 3 = triple word, 2 = double word, t = triple letter, d = double letter
const QUARTER = ['3..d...3', '.2...t..', '..2...d.', 'd..2...d', '....2...', '.t...t..', '..d...d.', '3..d...2'];
export const PREMIUM: string[] = Array.from({ length: 15 }, (_, r) =>
  Array.from({ length: 15 }, (_, c) => QUARTER[Math.min(r, 14 - r)][Math.min(c, 14 - c)]).join(''),
);

/** Board cell: upper-case letter, or lower-case when the tile is a blank. '' is empty. */
export interface ScrabbleState {
  board: string[][];
  racks: string[][];
  bag: string[];
  scores: number[];
  out: boolean[];
  turn: number;
  scoreless: number;
  last: { seat: number; kind: 'play' | 'exchange' | 'pass'; words: string[]; points: number; cells: [number, number][] } | null;
  result: GameResult | null;
}
export interface Placement { r: number; c: number; letter: string; blank?: boolean }
export type ScrabbleMove =
  | { type: 'place'; tiles: Placement[] }
  | { type: 'exchange'; letters: string[] }
  | { type: 'pass' };

const at = (b: string[][], r: number, c: number) => (r >= 0 && r < 15 && c >= 0 && c < 15 ? b[r][c] : '');

function removeFromRack(rack: string[], letters: string[]): string[] {
  const left = rack.slice();
  for (const l of letters) {
    const i = left.indexOf(l);
    if (i < 0) throw new RuleError('You do not have those tiles');
    left.splice(i, 1);
  }
  return left;
}

/** Validates geometry and returns the words formed with the score. Does not check the dictionary. */
export function scorePlacement(board: string[][], tiles: Placement[]): { words: string[]; points: number; board: string[][] } {
  if (!Array.isArray(tiles) || !tiles.length || tiles.length > 7) throw new RuleError('Place between one and seven tiles');
  const b = board.map((r) => r.slice());
  const fresh = new Set<string>();
  for (const t of tiles) {
    if (!t || !isInt(t.r, 0, 14) || !isInt(t.c, 0, 14) || !/^[A-Z]$/.test(String(t.letter))) throw new RuleError('Invalid tile');
    if (b[t.r][t.c]) throw new RuleError('That square is taken');
    b[t.r][t.c] = t.blank ? t.letter.toLowerCase() : t.letter;
    fresh.add(`${t.r},${t.c}`);
  }
  const sameRow = tiles.every((t) => t.r === tiles[0].r);
  const sameCol = tiles.every((t) => t.c === tiles[0].c);
  if (!sameRow && !sameCol) throw new RuleError('Tiles must be in one line');
  const [dr, dc] = sameRow ? [0, 1] : [1, 0];
  const pos = tiles.map((t) => (sameRow ? t.c : t.r));
  for (let i = Math.min(...pos); i <= Math.max(...pos); i++) {
    if (!(sameRow ? b[tiles[0].r][i] : b[i][tiles[0].c])) throw new RuleError('Tiles must not leave gaps');
  }
  const first = board.every((r) => r.every((x) => !x));
  if (first) {
    if (!fresh.has('7,7')) throw new RuleError('The first word must cover the centre star');
    if (tiles.length < 2) throw new RuleError('The first word needs at least two letters');
  } else if (!tiles.some((t) => [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([y, x]) => at(board, t.r + y, t.c + x)))) {
    throw new RuleError('Connect your word to tiles on the board');
  }
  const words: string[] = [];
  let points = 0;
  const read = (r: number, c: number, y: number, x: number) => {
    while (at(b, r - y, c - x)) { r -= y; c -= x; }
    let w = '', sum = 0, mult = 1;
    for (; at(b, r, c); r += y, c += x) {
      const ch = b[r][c];
      let v = ch === ch.toUpperCase() ? TILE_VALUES[ch] : 0;
      if (fresh.has(`${r},${c}`)) {
        const p = PREMIUM[r][c];
        if (p === 'd') v *= 2;
        if (p === 't') v *= 3;
        if (p === '2') mult *= 2;
        if (p === '3') mult *= 3;
      }
      sum += v;
      w += ch.toUpperCase();
    }
    if (w.length > 1) { words.push(w); points += sum * mult; }
  };
  read(tiles[0].r, tiles[0].c, dr, dc);
  for (const t of tiles) read(t.r, t.c, dc, dr);
  if (tiles.length === 7) points += 50;
  return { words, points, board: b };
}

function endGame(s: ScrabbleState, finisher: number | null, reason: string) {
  const left = s.racks.map((r) => r.reduce((a, l) => a + TILE_VALUES[l], 0));
  s.scores = s.scores.map((v, i) => v - left[i]);
  if (finisher !== null) s.scores[finisher] += left.reduce((a, v) => a + v, 0);
  s.result = byScore(s.scores, s.out, reason);
}

function advance(s: ScrabbleState, seat: number) {
  s.turn = nextSeat(seat, s.out);
  // Every player scoreless in two (four players) or three (two players) successive rounds ends the game.
  const limit = Math.max(6, s.out.filter((o) => !o).length * 2);
  if (s.scoreless >= limit) endGame(s, null, 'No more scoring moves');
}

export const scrabble: Engine<ScrabbleState, ScrabbleMove> = {
  id: 'scrabble',
  minPlayers: 2,
  maxPlayers: 4,
  clock: 'turn',
  init(n, ctx) {
    const bag = shuffle(Object.entries(COUNTS).flatMap(([l, k]) => Array<string>(k).fill(l)), ctx.rand);
    return {
      board: Array.from({ length: 15 }, () => Array<string>(15).fill('')),
      racks: Array.from({ length: n }, () => bag.splice(-7)),
      bag, scores: Array(n).fill(0), out: Array(n).fill(false), turn: ctx.rand(n), scoreless: 0, last: null, result: null,
    };
  },
  actors: (s) => (s.result ? [] : [s.turn]),
  apply(prev, seat, move, ctx) {
    const s = clone(prev);
    if (s.turn !== seat) throw new RuleError('It is not your turn');
    if (move.type === 'pass') {
      s.scoreless++;
      s.last = { seat, kind: 'pass', words: [], points: 0, cells: [] };
    } else if (move.type === 'exchange') {
      if (!Array.isArray(move.letters) || !move.letters.length || move.letters.length > 7) throw new RuleError('Choose tiles to exchange');
      if (s.bag.length < 7) throw new RuleError('Exchanges need at least seven tiles in the bag');
      const left = removeFromRack(s.racks[seat], move.letters);
      const drawn = s.bag.splice(-move.letters.length);
      s.racks[seat] = [...left, ...drawn];
      s.bag = shuffle([...s.bag, ...move.letters], ctx.rand);
      s.scoreless++;
      s.last = { seat, kind: 'exchange', words: [], points: 0, cells: [] };
    } else if (move.type === 'place') {
      const r = scorePlacement(s.board, move.tiles);
      const left = removeFromRack(s.racks[seat], move.tiles.map((t) => (t.blank ? '_' : t.letter)));
      if (!ctx.isWord) throw new Error('Scrabble needs a dictionary');
      const bad = r.words.filter((w) => !ctx.isWord!(w));
      if (bad.length) throw new RuleError(`Not in the dictionary: ${bad.join(', ')}`);
      s.board = r.board;
      s.scores[seat] += r.points;
      const n = Math.min(move.tiles.length, s.bag.length);
      s.racks[seat] = [...left, ...(n ? s.bag.splice(-n) : [])];
      s.scoreless = r.points ? 0 : s.scoreless + 1;
      s.last = { seat, kind: 'play', words: r.words, points: r.points, cells: move.tiles.map((t) => [t.r, t.c]) };
      if (!s.racks[seat].length) {
        endGame(s, seat, 'All tiles played');
        return s;
      }
    } else throw new RuleError('Unknown move');
    advance(s, seat);
    return s;
  },
  timeout(s, seat, ctx) { return this.apply(s, seat, { type: 'pass' }, ctx); },
  eliminate(prev, seat, ctx) {
    const s = clone(prev);
    s.out[seat] = true;
    s.bag = shuffle([...s.bag, ...s.racks[seat]], ctx.rand);
    s.racks[seat] = [];
    const w = lastStanding(s.out);
    if (w !== null) s.result = { winners: [w], draw: false, reason: 'All opponents left' };
    else if (s.turn === seat) s.turn = nextSeat(seat, s.out);
    return s;
  },
  result: (s) => s.result,
  scores: (s) => s.scores,
  view(s, seat) {
    const { racks, bag, ...open } = s;
    return { ...open, rack: seat === null ? [] : racks[seat], rackCounts: racks.map((r) => r.length), bagCount: bag.length };
  },
};
