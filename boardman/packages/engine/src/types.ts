/** Thrown for any move the rules do not allow. The message is shown to the player. */
export class RuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuleError';
  }
}

/** Uniform random integer in [0, max). The server supplies a CSPRNG; tests supply a seeded one. */
export type RandInt = (max: number) => number;

export interface Ctx {
  rand: RandInt;
  /** Dictionary lookup (upper-case word). Only Scrabble uses it. */
  isWord?: (word: string) => boolean;
}

export interface GameResult {
  /** Winning seats. More than one means a shared win. Empty means a draw. */
  winners: number[];
  draw: boolean;
  reason: string;
}

export type Options = Record<string, unknown>;

/**
 * Every game implements this contract. Engines are pure: they clone state,
 * never perform I/O, and state is always JSON-serialisable.
 */
export interface Engine<S = any, M = any> {
  id: GameId;
  minPlayers: number;
  maxPlayers: number;
  /** 'turn': fresh clock every turn. 'match': each player has a total clock (chess). */
  clock: 'turn' | 'match';
  init(players: number, ctx: Ctx, options?: Options): S;
  /** Seats the game is waiting for. */
  actors(state: S): number[];
  apply(state: S, seat: number, move: M, ctx: Ctx): S;
  /** Default action when a seat runs out of time. May end the game. */
  timeout(state: S, seat: number, ctx: Ctx): S;
  /** Seat resigns or forfeits. */
  eliminate(state: S, seat: number, ctx: Ctx): S;
  result(state: S): GameResult | null;
  scores(state: S): number[];
  /** What `seat` is allowed to see; null is a spectator. Hidden information must be removed here. */
  view(state: S, seat: number | null): unknown;
}

export type GameId = 'scrabble' | 'chess' | 'monopoly' | 'whot' | 'ludo' | 'ayo';

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function shuffle<T>(items: T[], rand: RandInt): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Next seat after `from` that is still in the game. */
export function nextSeat(from: number, out: boolean[]): number {
  const n = out.length;
  for (let i = 1; i <= n; i++) {
    const s = (from + i) % n;
    if (!out[s]) return s;
  }
  return from;
}

export function lastStanding(out: boolean[]): number | null {
  const alive = out.flatMap((o, i) => (o ? [] : [i]));
  return alive.length === 1 ? alive[0] : null;
}

/** Winners by highest score among seats still in. All tied = draw. */
export function byScore(scores: number[], out: boolean[], reason: string): GameResult {
  const alive = scores.flatMap((_, i) => (out[i] ? [] : [i]));
  const best = Math.max(...alive.map((i) => scores[i]));
  const winners = alive.filter((i) => scores[i] === best);
  if (winners.length === scores.length) return { winners: [], draw: true, reason };
  return { winners, draw: false, reason };
}

export const isInt = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
