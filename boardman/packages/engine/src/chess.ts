import { Chess } from 'chess.js';
import { clone, RuleError, type Engine, type GameResult } from './types';

export interface ChessState {
  fen: string;
  moves: { san: string; from: string; to: string }[];
  /** Position counts for threefold repetition (keyed on board, side, castling, en passant). */
  seen: Record<string, number>;
  drawOffer: number | null;
  /** Ply at which each seat last offered a draw; stops offer spam. */
  offeredAt: number[];
  result: GameResult | null;
}
export type ChessMove =
  | { type: 'move'; from: string; to: string; promotion?: string }
  | { type: 'offer_draw' }
  | { type: 'accept_draw' }
  | { type: 'decline_draw' };

const key = (fen: string) => fen.split(' ').slice(0, 4).join(' ');
const turnOf = (fen: string) => (fen.split(' ')[1] === 'w' ? 0 : 1);
const draw = (reason: string): GameResult => ({ winners: [], draw: true, reason });

/** Can this side possibly deliver mate? A lone king cannot win on time or by resignation. */
function canMate(fen: string, seat: number): boolean {
  const board = fen.split(' ')[0];
  const mine = [...board].filter((c) => (seat === 0 ? /[QRBNP]/ : /[qrbnp]/).test(c));
  return mine.length > 0;
}

export const chess: Engine<ChessState, ChessMove> = {
  id: 'chess',
  minPlayers: 2,
  maxPlayers: 2,
  clock: 'match',
  init() {
    const fen = new Chess().fen();
    return { fen, moves: [], seen: { [key(fen)]: 1 }, drawOffer: null, offeredAt: [-99, -99], result: null };
  },
  actors: (s) => (s.result ? [] : [turnOf(s.fen)]),
  apply(prev, seat, move) {
    const s = clone(prev);
    // Draw offers can be made or answered by either side at any time.
    if (move.type === 'offer_draw') {
      if (s.drawOffer !== null) throw new RuleError('A draw offer is already open');
      if (s.moves.length - s.offeredAt[seat] < 6) throw new RuleError('Wait a few moves before offering a draw again');
      s.drawOffer = seat;
      s.offeredAt[seat] = s.moves.length;
      return s;
    }
    if (move.type === 'accept_draw' || move.type === 'decline_draw') {
      if (s.drawOffer === null || s.drawOffer === seat) throw new RuleError('There is no draw offer to answer');
      s.drawOffer = null;
      if (move.type === 'accept_draw') s.result = draw('Draw agreed');
      return s;
    }
    if (move.type !== 'move') throw new RuleError('Unknown move');
    if (turnOf(s.fen) !== seat) throw new RuleError('It is not your turn');
    const c = new Chess(s.fen);
    let m;
    try {
      m = c.move({ from: String(move.from), to: String(move.to), promotion: move.promotion ? String(move.promotion) : undefined });
    } catch {
      throw new RuleError('That move is not legal');
    }
    s.fen = c.fen();
    s.moves.push({ san: m.san, from: m.from, to: m.to });
    // Moving instead of answering declines the opponent's offer.
    if (s.drawOffer !== null && s.drawOffer !== seat) s.drawOffer = null;
    const k = key(s.fen);
    s.seen[k] = (s.seen[k] ?? 0) + 1;
    if (c.isCheckmate()) s.result = { winners: [seat], draw: false, reason: 'Checkmate' };
    else if (c.isStalemate()) s.result = draw('Stalemate');
    else if (c.isInsufficientMaterial()) s.result = draw('Insufficient material');
    else if (s.seen[k] >= 3) s.result = draw('Threefold repetition');
    else if (Number(s.fen.split(' ')[4]) >= 100) s.result = draw('Fifty-move rule');
    return s;
  },
  timeout(prev, seat) {
    const s = clone(prev);
    const opp = 1 - seat;
    s.result = canMate(s.fen, opp)
      ? { winners: [opp], draw: false, reason: 'Won on time' }
      : draw('Time ran out, but the opponent cannot checkmate');
    return s;
  },
  eliminate(prev, seat) {
    const s = clone(prev);
    s.result = { winners: [1 - seat], draw: false, reason: 'Opponent left the game' };
    return s;
  },
  result: (s) => s.result,
  scores(s) {
    const v: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    const out = [0, 0];
    for (const ch of s.fen.split(' ')[0]) {
      const x = v[ch.toLowerCase()];
      if (x) out[ch === ch.toUpperCase() ? 0 : 1] += x;
    }
    return out;
  },
  view(s, seat) {
    const c = new Chess(s.fen);
    const legal =
      seat !== null && !s.result && turnOf(s.fen) === seat
        ? c.moves({ verbose: true }).map((m) => ({ from: m.from, to: m.to, promotion: m.promotion }))
        : [];
    return {
      fen: s.fen, moves: s.moves, drawOffer: s.drawOffer, turn: turnOf(s.fen), check: c.isCheck(), legal,
    };
  },
};
