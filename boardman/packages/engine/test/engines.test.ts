import { describe, expect, it } from 'vitest';
import {
  ayo, ayoLegal, chess, ludo, monopoly, scorePlacement, scrabble, WHOT_DECK, whot, whotPoints,
  type Ctx, type LudoState, type WhotState, type AyoState,
} from '../src';

const seeded = (seed: number): Ctx => {
  let x = seed * 2654435761 + 1;
  return {
    rand: (n) => { x = (Math.imul(x ^ (x >>> 15), 2246822507) + 0x9e3779b9) | 0; return ((x ^ (x >>> 13)) >>> 0) % n; },
    isWord: (w) => ['CAT', 'CATS', 'AT', 'DOG', 'SO'].includes(w),
  };
};
/** Rolls that return the queued die faces. */
const dice = (...faces: number[]): Ctx => ({ rand: () => { if (!faces.length) throw new Error('no dice left'); return faces.shift()! - 1; } });
const card = (shape: string, n: number, k = 0) => WHOT_DECK.filter((c) => c.shape === shape && c.n === n)[k].id;

describe('chess', () => {
  const play = (moves: string[]) => moves.reduce((s, m, i) => chess.apply(s, i % 2, { type: 'move', from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }, seeded(1)), chess.init(2, seeded(1)));
  it('detects checkmate', () => expect(chess.result(play(['f2f3', 'e7e5', 'g2g4', 'd8h4']))).toMatchObject({ winners: [1], draw: false }));
  it('rejects illegal and out-of-turn moves', () => {
    expect(() => play(['e2e5'])).toThrow('not legal');
    expect(() => chess.apply(chess.init(2, seeded(1)), 1, { type: 'move', from: 'e7', to: 'e5' }, seeded(1))).toThrow('not your turn');
  });
  it('draws on threefold repetition', () => {
    const loop = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
    expect(chess.result(play([...loop, ...loop]))).toMatchObject({ draw: true, reason: 'Threefold repetition' });
  });
  it('handles castling, en passant and promotion', () => {
    expect(play(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1g1']).fen).toContain('RNBQ1RK1');
    expect(play(['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']).moves.at(-1)!.san).toBe('exd6');
    expect(play(['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'h7h6', 'b7a8q']).fen).toMatch(/^Qn/);
  });
  it('draws on time when the opponent has a bare king', () => {
    const s = { ...chess.init(2, seeded(1)), fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1' };
    expect(chess.result(chess.timeout(s, 0, seeded(1)))!.draw).toBe(true);
    expect(chess.result(chess.timeout(s, 1, seeded(1)))!.winners).toEqual([0]);
  });
  it('agrees draws only with the other player', () => {
    const s = chess.apply(chess.init(2, seeded(1)), 0, { type: 'offer_draw' }, seeded(1));
    expect(() => chess.apply(s, 0, { type: 'accept_draw' }, seeded(1))).toThrow();
    expect(chess.result(chess.apply(s, 1, { type: 'accept_draw' }, seeded(1)))!.draw).toBe(true);
  });
});

describe('ludo', () => {
  const base = (over: Partial<LudoState> = {}): LudoState => ({ ...ludo.init(2, dice(1)), turn: 0, ...over });
  it('needs a six to leave the yard', () => {
    expect(ludo.apply(base(), 0, { type: 'roll' }, dice(5)).turn).toBe(1);
    const s = ludo.apply(base(), 0, { type: 'roll' }, dice(6));
    const t = ludo.apply(s, 0, { type: 'move', token: 0 }, dice());
    expect(t.tokens[0][0]).toBe(0);
    expect([t.turn, t.phase]).toEqual([0, 'roll']);
  });
  it('captures on open squares but not on safe ones', () => {
    // Seat 1 is colour 2 (start 26). Seat 0 at 27 meets seat 1 at progress 4 on square 30.
    const s = ludo.apply(base({ tokens: [[27, -1, -1, -1], [4, -1, -1, -1]] }), 0, { type: 'roll' }, dice(3));
    const t = ludo.apply(s, 0, { type: 'move', token: 0 }, dice());
    expect(t.tokens[1][0]).toBe(-1);
    expect(t.turn).toBe(0);
    const u = ludo.apply(base({ tokens: [[31, -1, -1, -1], [8, -1, -1, -1]] }), 0, { type: 'roll' }, dice(3));
    expect(ludo.apply(u, 0, { type: 'move', token: 0 }, dice()).tokens[1][0]).toBe(8);
  });
  it('loses the turn on three sixes and needs an exact finish', () => {
    expect(ludo.apply(base({ sixes: 2 }), 0, { type: 'roll' }, dice(6)).turn).toBe(1);
    expect(ludo.apply(base({ tokens: [[54, -1, -1, -1], [-1, -1, -1, -1]] }), 0, { type: 'roll' }, dice(3)).turn).toBe(1);
  });
  it('wins with the last token home', () => {
    const s = ludo.apply(base({ tokens: [[56, 56, 56, 54], [-1, -1, -1, -1]] }), 0, { type: 'roll' }, dice(2));
    expect(ludo.result(ludo.apply(s, 0, { type: 'move', token: 3 }, dice()))!.winners).toEqual([0]);
  });
});

describe('ayo', () => {
  const base = (pits: number[], over: Partial<AyoState> = {}): AyoState => ({ ...ayo.init(2, seeded(1)), turn: 0, pits, ...over });
  it('captures twos and threes backwards', () => {
    const s = ayo.apply(base([0, 0, 0, 0, 0, 3, 1, 2, 1, 5, 0, 0]), 0, { type: 'sow', pit: 5 }, seeded(1));
    expect(s.store[0]).toBe(7);
    expect(s.pits.slice(6, 9)).toEqual([0, 0, 0]);
  });
  it('skips the starting pit on a full lap', () => {
    const s = ayo.apply(base([0, 0, 0, 0, 0, 12, 9, 9, 9, 9, 0, 0]), 0, { type: 'sow', pit: 5 }, seeded(1));
    expect(s.pits[5]).toBe(0);
  });
  it('does not let a move take everything', () => {
    const s = ayo.apply(base([4, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0]), 0, { type: 'sow', pit: 5 }, seeded(1));
    expect(s.store[0]).toBe(0);
    expect(s.pits[6]).toBe(2);
  });
  it('forces feeding', () => expect(ayoLegal(base([1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0]))).toEqual([5]));
  it('relay variant captures opposite', () => {
    const s = ayo.apply(base([1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 3], { variant: 'relay' }), 0, { type: 'sow', pit: 0 }, seeded(1));
    expect(s.store[0]).toBe(6);
  });
});

describe('whot', () => {
  const base = (over: Partial<WhotState>): WhotState => ({ ...whot.init(3, seeded(3)), turn: 0, pile: [card('circle', 7)], called: null, pending: null, ...over });
  it('has the 54-card Nigerian deck', () => expect(WHOT_DECK).toHaveLength(54));
  it('stacks pick twos and only accepts a two in defence', () => {
    const h = [[card('circle', 2), card('cross', 3)], [card('star', 2), card('circle', 3), card('whot', 20)], [card('cross', 7)]];
    const s = whot.apply(base({ hands: h }), 0, { type: 'play', card: h[0][0] }, seeded(1));
    expect(() => whot.apply(s, 1, { type: 'play', card: h[1][2], shape: 'star' }, seeded(1))).toThrow('Play a 2 or pick 2');
    const t = whot.apply(s, 1, { type: 'play', card: h[1][0] }, seeded(1));
    const u = whot.apply(t, 2, { type: 'draw' }, seeded(1));
    expect(u.hands[2]).toHaveLength(5);
    expect(u.turn).toBe(0);
  });
  it('applies hold on, suspension, general market and whot', () => {
    const run = (n: number, shape = 'circle') => { const c = card(shape, n); return whot.apply(base({ hands: [[c, card('star', 7)], [0], [1]] }), 0, { type: 'play', card: c, shape: 'cross' }, seeded(1)); };
    expect(run(1).turn).toBe(0);
    expect(run(8).turn).toBe(2);
    const g = run(14);
    expect([g.turn, g.hands[1].length, g.hands[2].length]).toEqual([0, 2, 2]);
    expect(run(20, 'whot').called).toBe('cross');
  });
  it('counts the market when it runs out', () => {
    const s = whot.apply(base({ market: [card('cross', 1)], hands: [[card('star', 8)], [card('square', 3)], [card('square', 14)]] }), 0, { type: 'draw' }, seeded(1));
    expect(s.result!.winners).toEqual([1]);
    expect(whotPoints([card('star', 8)])).toBe(16);
  });
  it('never leaks hands or the market', () => {
    const s = whot.init(3, seeded(1));
    for (const seat of [0, null]) {
      const v = whot.view(s, seat) as Record<string, unknown>;
      expect(v).not.toHaveProperty('market');
      expect(v).not.toHaveProperty('hands');
      expect(v.reveal).toBeNull();
    }
    expect((whot.view(s, null) as any).hand).toEqual([]);
  });
});

describe('scrabble', () => {
  const empty = () => Array.from({ length: 15 }, () => Array<string>(15).fill(''));
  const word = (w: string, r: number, c: number) => [...w].map((letter, i) => ({ r, c: c + i, letter }));
  it('scores premiums, cross words, blanks and the bingo', () => {
    const a = scorePlacement(empty(), word('CAT', 7, 7));
    expect(a.points).toBe(10);
    const b = scorePlacement(a.board, [{ r: 7, c: 10, letter: 'S' }]);
    expect(b).toMatchObject({ words: ['CATS'], points: 6 });
    expect(scorePlacement(empty(), word('CAT', 7, 7).map((t) => ({ ...t, blank: t.letter === 'C' }))).points).toBe(4);
    // ABCDEFG from (7,1): double letter on D, double word on centre.
    expect(scorePlacement(empty(), word('ABCDEFG', 7, 1)).points).toBe((1 + 3 + 6 + 2 + 1 + 4 + 2) * 2 + 50);
  });
  it('enforces geometry, rack and dictionary', () => {
    expect(() => scorePlacement(empty(), word('CAT', 0, 0))).toThrow('centre');
    const a = scorePlacement(empty(), word('CAT', 7, 7)).board;
    expect(() => scorePlacement(a, word('DOG', 0, 0))).toThrow('Connect');
    expect(() => scorePlacement(a, [{ r: 6, c: 7, letter: 'A' }, { r: 6, c: 9, letter: 'B' }])).toThrow('gaps');
    const s = { ...scrabble.init(2, seeded(1)), turn: 0 };
    s.racks = [['C', 'A', 'T', 'Q', 'Z', 'X', '_'], s.racks[1]];
    expect(() => scrabble.apply(s, 0, { type: 'place', tiles: word('DOG', 7, 7) }, seeded(1))).toThrow('do not have');
    expect(() => scrabble.apply(s, 0, { type: 'place', tiles: word('TAC', 7, 7) }, seeded(1))).toThrow('dictionary');
    const t = scrabble.apply(s, 0, { type: 'place', tiles: word('CAT', 7, 7) }, seeded(1));
    expect([t.scores[0], t.racks[0].length, t.bag.length]).toEqual([10, 7, 83]);
    const v = scrabble.view(t, null) as any;
    expect(v.racks ?? v.bag).toBeUndefined();
    expect(v.rack).toEqual([]);
  });
});

describe('monopoly', () => {
  const base = () => ({ ...monopoly.init(3, seeded(1)), turn: 0, starter: 0 });
  const go = (s: any, seat: number, m: any, c = seeded(1)) => monopoly.apply(s, seat, m, c);
  it('buys, charges rent and doubles a full group', () => {
    let s = go(base(), 0, { type: 'roll' }, dice(1, 2));
    s = go(s, 0, { type: 'buy' });
    expect(s.cash[0]).toBe(1440);
    s = go(go(s, 0, { type: 'end' }), 1, { type: 'roll' }, dice(1, 2));
    expect([s.cash[0], s.cash[1]]).toEqual([1444, 1496]);
    s.deeds[1] = { owner: 0, houses: 0, mortgaged: false };
    s = go(go(s, 1, { type: 'end' }), 2, { type: 'roll' }, dice(1, 2));
    expect(s.cash[2]).toBe(1492);
  });
  it('auctions a declined property', () => {
    let s = go(go(base(), 0, { type: 'roll' }, dice(1, 2)), 0, { type: 'decline' });
    s = go(s, monopoly.actors(s)[0], { type: 'bid', amount: 10 });
    const second = monopoly.actors(s)[0];
    s = go(s, second, { type: 'bid', amount: 20 });
    s = go(s, monopoly.actors(s)[0], { type: 'pass' });
    s = go(s, monopoly.actors(s)[0], { type: 'pass' });
    expect(s.deeds[3].owner).toBe(second);
    expect(s.cash[second]).toBe(1480);
  });
  it('jails after three doubles and builds evenly', () => {
    let s: any = base();
    s.doubles = 2;
    s = go(s, 0, { type: 'roll' }, dice(2, 2));
    expect([s.pos[0], s.jail[0]]).toEqual([10, 0]);
    s.deeds = { 1: { owner: 0, houses: 0, mortgaged: false }, 3: { owner: 0, houses: 0, mortgaged: false } };
    s = go(s, 0, { type: 'build', prop: 1 });
    expect(() => go(s, 0, { type: 'build', prop: 1 })).toThrow('evenly');
  });
  it('makes a debtor raise cash, then bankrupts to the creditor', () => {
    let s: any = base();
    s.cash = [10, 1500, 1500];
    s.deeds = { 3: { owner: 1, houses: 5, mortgaged: false }, 5: { owner: 0, houses: 0, mortgaged: false } };
    s = go(s, 0, { type: 'roll' }, dice(1, 2));
    expect(s.debts).toHaveLength(1);
    expect(() => go(s, 0, { type: 'settle' })).toThrow('You need 450');
    s = go(s, 0, { type: 'mortgage', prop: 5 });
    s = go(s, 0, { type: 'bankrupt' });
    expect([s.out[0], s.deeds[5].owner, s.cash[1], s.turn]).toEqual([true, 1, 1610, 1]);
  });
  it('swaps property only when both sides agree', () => {
    let s: any = base();
    s.deeds = { 1: { owner: 0, houses: 0, mortgaged: false }, 5: { owner: 1, houses: 0, mortgaged: false } };
    s = go(s, 0, { type: 'trade', to: 1, give: { cash: 100, props: [1], jailCards: 0 }, get: { cash: 0, props: [5], jailCards: 0 } });
    expect(() => go(s, 0, { type: 'accept' })).toThrow('not your turn');
    s = go(s, 1, { type: 'accept' });
    expect([s.deeds[1].owner, s.deeds[5].owner, s.cash[0], s.turn]).toEqual([1, 0, 1400, 0]);
  });
  it('ends on the round limit by net worth', () => {
    const s: any = { ...base(), maxRounds: 1, turn: 2, phase: 'act', cash: [1500, 1600, 1500] };
    expect(go(s, 2, { type: 'end' }).result).toMatchObject({ winners: [1], draw: false });
  });
});
