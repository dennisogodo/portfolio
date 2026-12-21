import { describe, expect, it } from 'vitest';
import { ENGINES, groupProps, netWorth, type Ctx, type GameId } from '../src';

const seeded = (seed: number): Ctx => {
  let x = seed * 2654435761 + 1;
  return {
    rand: (n) => { x = (Math.imul(x ^ (x >>> 15), 2246822507) + 0x9e3779b9) | 0; return ((x ^ (x >>> 13)) >>> 0) % n; },
    isWord: (w) => ['CAT', 'CATS', 'AT', 'DOG', 'SO'].includes(w),
  };
};

/** Random legal-ish play to the end, checking conservation rules on every step. */
function randomMove(id: GameId, s: any, seat: number, c: Ctx): any {
  const v = ENGINES[id].view(s, seat) as any;
  const pick = <T,>(a: T[]) => a[c.rand(a.length)];
  switch (id) {
    case 'chess': return { type: 'move', ...pick(v.legal as object[]) };
    case 'ludo': return v.phase === 'roll' ? { type: 'roll' } : { type: 'move', token: pick(v.legal) };
    case 'ayo': return { type: 'sow', pit: pick(v.legal) };
    case 'whot': return v.playable.length ? { type: 'play', card: pick(v.playable), shape: pick(['circle', 'cross', 'star']) } : { type: 'draw' };
    case 'scrabble': return s.bag.length >= 7 && c.rand(3) ? { type: 'exchange', letters: s.racks[seat].slice(0, 3) } : { type: 'pass' };
    case 'monopoly': {
      if (v.debts.length) return null;
      if (v.trade) return { type: c.rand(2) ? 'accept' : 'reject' };
      if (v.auction) return v.auction.bid + 10 <= v.cash[seat] && c.rand(3) ? { type: 'bid', amount: v.auction.bid + 10 } : { type: 'pass' };
      if (v.phase === 'buy') return v.cash[seat] >= 400 ? { type: 'buy' } : { type: 'decline' };
      if (v.can.build.length) return { type: 'build', prop: pick(v.can.build) };
      const other = (seat + 1) % v.out.length;
      const props = Object.keys(v.deeds).map(Number).filter((i) => v.deeds[i].owner === seat && !groupProps(i).some((j) => v.deeds[j]?.houses));
      if (!v.out[other] && props.length && v.tradesThisTurn < 3 && !c.rand(6)) return { type: 'trade', to: other, give: { cash: 0, props: [pick(props)], jailCards: 0 }, get: { cash: Math.min(50, v.cash[other]), props: [], jailCards: 0 } };
      return { type: v.phase === 'roll' ? 'roll' : 'end' };
    }
  }
}
const invariants: Record<GameId, (s: any) => void> = {
  chess: () => {},
  ludo: (s) => s.tokens.flat().forEach((p: number) => expect(p >= -1 && p <= 56).toBe(true)),
  ayo: (s) => expect([...s.pits, ...s.store].reduce((a: number, b: number) => a + b, 0)).toBe(48),
  whot: (s) => expect(new Set([...s.hands.flat(), ...s.market, ...s.pile]).size).toBe(54),
  scrabble: (s) => expect(s.racks.flat().length + s.bag.length + s.board.flat().filter(Boolean).length).toBe(100),
  monopoly: (s) => {
    s.cash.forEach((c: number) => expect(c).toBeGreaterThanOrEqual(0));
    expect(s.fortune.length + s.community.length + s.jailCards.flat().length).toBe(32);
    s.out.forEach((o: boolean, i: number) => { if (o) expect(netWorth(s, i)).toBe(0); });
    expect(s.cash.every(Number.isInteger)).toBe(true);
  },
};
export const playthroughs = (id: GameId) => describe(`${id}: random playthroughs finish and conserve pieces`, () => {
  {
    const e: any = ENGINES[id];
    for (let n = e.minPlayers; n <= e.maxPlayers; n++) {
      it(`${id} with ${n} players`, () => {
        for (let g = 0; g < (id === 'chess' ? 4 : 60); g++) {
          const c = seeded(g * 7 + n);
          let s = e.init(n, c, id === 'ayo' && g % 2 ? { variant: 'relay' } : {});
          let steps = 0;
          while (!e.result(s)) {
            const seat = e.actors(s)[0];
            expect(seat).toBeTypeOf('number');
            const r = c.rand(id === 'chess' ? 1e6 : 40);
            const m = r === 0 ? null : randomMove(id, s, seat, c);
            if (r === 1 && steps > 60 && n > 2) s = e.eliminate(s, c.rand(n) === seat ? seat : (s.out as boolean[]).findIndex((o) => !o), c);
            else s = m ? e.apply(s, seat, m, c) : e.timeout(s, seat, c);
            invariants[id](s);
            JSON.stringify(e.view(s, null));
            if (++steps > 20000) throw new Error('did not finish');
          }
          const res = e.result(s)!;
          expect(res.draw ? res.winners.length === 0 : res.winners.length > 0).toBe(true);
          expect(e.actors(s)).toEqual([]);
        }
      }, 30_000);
    }
  }
});
