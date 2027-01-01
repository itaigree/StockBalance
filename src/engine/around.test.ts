import { describe, expect, it } from 'vitest';
import type { Category } from '../types';
import { planAround, planPurchase } from './index';
import type { Bought, PlanInput } from './types';

const cat = (id: string, targets: Record<string, number>, holdings: Record<string, number> = {}): Category => ({
  id,
  name: id,
  color: '#000',
  targets: Object.entries(targets).map(([ticker, percent]) => ({ ticker, percent })),
  holdings,
  cashIls: 0,
  contribution: { kind: 'none' },
});
const input = (budgets: Record<string, number>, options: Partial<PlanInput['options']> = {}, usdIls = 1): PlanInput => ({
  categories: [cat('p', { A: 50, B: 50 }), cat('q', { B: 50, C: 50 })],
  prices: { A: 10, B: 20, C: 30 },
  usdIls,
  fxFeePercent: 0,
  budgetsIls: budgets,
  options: { wholeShares: true, minOrderUsd: 0, maxTickers: null, ...options },
});
const shares = (r: ReturnType<typeof planAround>) => Object.fromEntries(r.orders.map((o) => [o.ticker, o.shares]));

describe('planning around what was already bought', () => {
  it('is the plan itself while it buys at least that, at the price that was paid', () => {
    const plain = planPurchase(input({ p: 400, q: 600 }));
    const some: Bought[] = plain.orders.map((o) => ({
      ticker: o.ticker,
      shares: Math.ceil(o.shares / 2),
      priceUsd: o.priceUsd,
      split: { p: Math.ceil(o.shares / 2) },
    }));
    expect(planAround(input({ p: 400, q: 600 }), some)).toEqual(plain);
    expect(planAround(input({ p: 400, q: 600 }), [])).toEqual(plain);
  });

  it('counts what was paid when the price changed since', () => {
    // 10 A at 12, while A costs 10 now: 280 of the 400 are left.
    const r = planAround(input({ p: 400, q: 0 }), [{ ticker: 'A', shares: 10, priceUsd: 12, split: { p: 10 } }]);
    const a = r.orders.find((o) => o.ticker === 'A')!;
    expect(a.costUsd).toBe(10 * 12 + (a.shares - 10) * 10);
    expect(r.totals.spentIls).toBeCloseTo(r.orders.reduce((s, o) => s + o.costUsd, 0), 9);
    expect(r.totals.leftoverIls).toBeGreaterThanOrEqual(0);
  });

  it('keeps those shares and plans only what is left of the money', () => {
    // 30 A were bought at 10 (300): more than the 20 the plan would buy.
    const r = planAround(input({ p: 400, q: 0 }), [{ ticker: 'A', shares: 30, priceUsd: 10, split: { p: 30 } }]);
    expect(shares(r)).toEqual({ A: 30, B: 5 });
    expect(r.around).toEqual(['A']);
    expect(r.totals).toMatchObject({ budgetIls: 400, spentIls: 400, leftoverIls: 0 });
    expect(r.categories[0].before.investedUsd).toBe(0);
    expect(r.categories[0].after.investedUsd).toBe(400);
  });

  it('buys no more when they cost more than there is, and says by how much', () => {
    const r = planAround(input({ p: 200, q: 0 }), [{ ticker: 'A', shares: 30, priceUsd: 10, split: { p: 30 } }]);
    expect(shares(r)).toEqual({ A: 30 });
    expect(r.totals.leftoverIls).toBe(-100);
  });

  it('keeps back in the other categories what one of them spent too much', () => {
    const r = planAround(input({ p: 200, q: 600 }), [{ ticker: 'A', shares: 30, priceUsd: 10, split: { p: 30 } }]);
    expect(r.categories[0].leftoverIls).toBe(-100);
    expect(r.totals.leftoverIls).toBeGreaterThanOrEqual(0);
    expect(r.categories[1].spentIls).toBeLessThanOrEqual(500);
  });

  it('counts a stock that is skipped now, and the limit on different stocks', () => {
    const gone = planAround(input({ p: 400, q: 600 }, { excludeTickers: ['A'] }), [{ ticker: 'A', shares: 10, priceUsd: 10, split: { p: 10 } }]);
    expect(shares(gone).A).toBe(10);
    const one = planAround(input({ p: 400, q: 600 }, { maxTickers: 1, excludeTickers: ['A'] }), [{ ticker: 'A', shares: 10, priceUsd: 10, split: { p: 10 } }]);
    expect(shares(one)).toEqual({ A: 10 });
  });

  it('never plans more than the money, whatever was bought, and always keeps what was', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 400; i++) {
      const at = input(
        { p: Math.round(rnd() * 900), q: Math.round(rnd() * 900) },
        { wholeShares: rnd() < 0.7, minOrderUsd: rnd() < 0.3 ? 60 : 0, maxTickers: rnd() < 0.3 ? 2 : null, excludeTickers: rnd() < 0.3 ? ['B'] : [] },
        1 + rnd() * 3,
      );
      const bought: Bought[] = ['A', 'B', 'C'].flatMap((ticker) => {
        if (rnd() < 0.5) return [];
        const n = 1 + Math.floor(rnd() * 20);
        const p = ticker === 'A' ? 1 : ticker === 'C' ? 0 : rnd();
        return [{ ticker, shares: n, priceUsd: at.prices[ticker] * (0.9 + rnd() * 0.2), split: { p: n * p, q: n * (1 - p) } }];
      });
      const r = planAround(at, bought);
      for (const b of bought) expect(shares(r)[b.ticker]).toBeGreaterThanOrEqual(b.shares - 1e-9);
      const spent = r.orders.reduce((s, o) => s + o.costUsd, 0) * at.usdIls;
      expect(r.totals.spentIls).toBeCloseTo(spent, 6);
      expect(r.totals.leftoverIls).toBeCloseTo(r.totals.budgetIls - spent, 6);
      for (const c of r.categories) expect(c.leftoverIls).toBeCloseTo(c.budgetIls - c.spentIls, 6);
      for (const o of r.orders) {
        const parts = r.categories.reduce((s, c) => s + (c.buys.find((x) => x.ticker === o.ticker)?.shares ?? 0), 0);
        expect(parts).toBeCloseTo(o.shares, 6);
      }
      // What was bought alone may cost more; what is still to buy never makes it so.
      const more = r.orders.some((o) => o.shares > (bought.find((b) => b.ticker === o.ticker)?.shares ?? 0) + 1e-9);
      if (more) expect(r.totals.leftoverIls).toBeGreaterThan(-0.01);
    }
  });
});
