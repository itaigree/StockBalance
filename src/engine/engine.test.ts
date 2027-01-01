import { describe, expect, it } from 'vitest';
import type { Category, ContributionRule } from '../types';
import { apportion } from './apportion';
import { mergeCategories } from './categoryOps';
import { applyTransaction, revertTransaction, transactionFromBuy, transactionFromPlan, transactionFromSale } from './ledger';
import { planPurchase, roundWeights } from './plan';
import { splitContribution } from './split';
import type { PlanInput, PlanOptions } from './types';
import { unpricedHoldings, valueCategory } from './valuation';
import { waterfill } from './waterfill';

function cat(
  id: string,
  targets: Record<string, number>,
  holdings: Record<string, number> = {},
  extra: Partial<Category> = {},
): Category {
  return {
    id,
    name: id,
    color: '#000',
    targets: Object.entries(targets).map(([ticker, percent]) => ({ ticker, percent })),
    holdings,
    cashIls: 0,
    contribution: { kind: 'none' },
    ...extra,
  };
}

const NO_LIMITS: PlanOptions = { wholeShares: false, minOrderUsd: 0, maxTickers: null };

/** A plan input where 1 USD = 1 ILS, so budgets read as dollars. */
function input(categories: Category[], prices: Record<string, number>, budgets: Record<string, number>, options: Partial<PlanOptions> = {}): PlanInput {
  return { categories, prices, usdIls: 1, fxFeePercent: 0, budgetsIls: budgets, options: { ...NO_LIMITS, ...options } };
}

const sharesOf = (plan: ReturnType<typeof planPurchase>, categoryId: string) =>
  Object.fromEntries(plan.categories.find((c) => c.categoryId === categoryId)!.buys.map((b) => [b.ticker, b.shares]));
const orderMap = (plan: ReturnType<typeof planPurchase>) => Object.fromEntries(plan.orders.map((o) => [o.ticker, o.shares]));

describe('apportion', () => {
  it('splits so the parts add up exactly', () => {
    expect(apportion(10, [1, 1, 1], 2)).toEqual([3.34, 3.33, 3.33]);
    expect(apportion(1, [1, 2], 6)).toEqual([0.333333, 0.666667]);
    expect(apportion(5, [0, 3, 0], 0)).toEqual([0, 5, 0]);
  });

  it('returns zeros for zero weights', () => {
    expect(apportion(10, [0, 0], 2)).toEqual([0, 0]);
    expect(apportion(10, [], 2)).toEqual([]);
  });
});

describe('waterfill', () => {
  it('splits by weight when starting from nothing', () => {
    expect(waterfill([0, 0], [0.6, 0.4], 1000)).toEqual([600, 400]);
  });

  it('fills under-weight positions proportionally and skips over-weight ones', () => {
    // Targets 50/40/10, first one already at 700 of a final 1000 → the other two end at the same ratio.
    const x = waterfill([700, 0, 0], [0.5, 0.4, 0.1], 300);
    expect(x[0]).toBe(0);
    expect(x[1]).toBeCloseTo(240);
    expect(x[2]).toBeCloseTo(60);
  });

  it('reaches the targets exactly when the budget covers all gaps', () => {
    const x = waterfill([100, 300], [0.5, 0.5], 200);
    expect(x[0]).toBeCloseTo(200);
    expect(x[1]).toBeCloseTo(0);
  });

  it('never pushes a position above maxLevel', () => {
    // Only the over-weight position is allowed: nothing should be bought.
    expect(waterfill([900], [0.5], 100, 1000)).toEqual([0]);
    // Capped at the target value 0.5 × 1000 = 500.
    expect(waterfill([400], [0.5], 300, 1000)[0]).toBeCloseTo(100);
  });

  it('handles no budget and no weights', () => {
    expect(waterfill([1, 2], [0.5, 0.5], 0)).toEqual([0, 0]);
    expect(waterfill([1, 2], [0, 0], 100)).toEqual([0, 0]);
  });
});

describe('splitContribution', () => {
  const c = (id: string, contribution: ContributionRule) => ({ id, name: id, contribution });

  it('takes fixed amounts first, then percents of the rest, then the remainder', () => {
    const r = splitContribution(10000, [
      c('kids', { kind: 'fixed', amountIls: 1000 }),
      c('pension', { kind: 'percent', percent: 70 }),
      c('invest', { kind: 'remainder' }),
      c('other', { kind: 'none' }),
    ]);
    expect(r.amounts).toEqual({ kids: 1000, pension: 6300, invest: 2700, other: 0 });
    expect(r.unassignedIls).toBe(0);
    expect(r.warnings).toEqual([]);
  });

  it('scales fixed amounts down when they exceed the total', () => {
    const r = splitContribution(1000, [
      c('a', { kind: 'fixed', amountIls: 1500 }),
      c('b', { kind: 'fixed', amountIls: 500 }),
      c('c', { kind: 'remainder' }),
    ]);
    expect(r.amounts).toEqual({ a: 750, b: 250, c: 0 });
    expect(r.warnings).toHaveLength(1);
  });

  it('scales percents down when they add up to more than 100', () => {
    const r = splitContribution(1000, [c('a', { kind: 'percent', percent: 150 }), c('b', { kind: 'percent', percent: 50 })]);
    expect(r.amounts).toEqual({ a: 750, b: 250 });
    expect(r.warnings).toHaveLength(1);
  });

  it('reports money that no category receives', () => {
    const r = splitContribution(1000, [c('a', { kind: 'percent', percent: 60 })]);
    expect(r.amounts).toEqual({ a: 600 });
    expect(r.unassignedIls).toBe(400);
    expect(r.warnings).toEqual([]);
  });

  it('does not scale percentages that add up to exactly 100', () => {
    // 17.6 + 48.2 + 34.2 is a hair above 100 in floating point.
    const cats = [cat('a', {}, {}, { contribution: { kind: 'percent', percent: 17.6 } }), cat('b', {}, {}, { contribution: { kind: 'percent', percent: 48.2 } }), cat('c', {}, {}, { contribution: { kind: 'percent', percent: 34.2 } })];
    const r = splitContribution(10000, cats);
    expect(r.warnings).toEqual([]);
    expect(r.amounts).toEqual({ a: 1760, b: 4820, c: 3420 });
  });

  it('rounds to agorot and still adds up exactly', () => {
    const r = splitContribution(100, [c('a', { kind: 'remainder' }), c('b', { kind: 'remainder' }), c('c', { kind: 'remainder' })]);
    expect(r.amounts).toEqual({ a: 33.34, b: 33.33, c: 33.33 });
  });

  it('rejects a negative total', () => {
    const r = splitContribution(-5, [c('a', { kind: 'remainder' })]);
    expect(r.amounts).toEqual({ a: 0 });
    expect(r.warnings).toHaveLength(1);
  });
});

describe('valueCategory', () => {
  it('lists targets first, then other holdings, with weights and differences', () => {
    const v = valueCategory(cat('c', { VOO: 60, BND: 40 }, { BND: 10, AAPL: 2, VOO: 6 }), { VOO: 100, BND: 50, AAPL: 100 });
    expect(v.investedUsd).toBe(600 + 500 + 200);
    expect(v.positions.map((p) => p.ticker)).toEqual(['VOO', 'BND', 'AAPL']);
    expect(v.positions[0].weightPercent).toBeCloseTo((600 / 1300) * 100);
    expect(v.positions[0].diffPercent).toBeCloseTo((600 / 1300) * 100 - 60);
    expect(v.positions[2].targetPercent).toBe(0);
    expect(v.missingPrices).toEqual([]);
  });

  it('flags missing prices and treats an empty category as 0% everywhere', () => {
    const v = valueCategory(cat('c', { VOO: 50, BND: 50 }), { VOO: 100 });
    expect(v.missingPrices).toEqual(['BND']);
    expect(v.positions[0].weightPercent).toBe(0);
    expect(v.positions[1].weightPercent).toBeNull();
  });

  it('lists the owned stocks a total cannot count, but not a target nobody owns yet', () => {
    const a = cat('a', { VOO: 50, BND: 50 }, { VOO: 2 });
    const b = cat('b', { VOO: 100 }, { VOO: 0.5, GLD: 3 });
    const at = (prices: Record<string, number>) => unpricedHoldings([a, b].map((c) => valueCategory(c, prices)));
    expect(at({ GLD: 300 })).toEqual([{ ticker: 'VOO', shares: 2.5 }]);
    expect(at({ VOO: 500, GLD: 300 })).toEqual([]);
  });

  it('scales targets that do not add up to 100', () => {
    const v = valueCategory(cat('c', { A: 30, B: 30 }), { A: 1, B: 1 });
    expect(v.positions.map((p) => p.targetPercent)).toEqual([50, 50]);
  });
});

describe('planPurchase', () => {
  it('buys whole shares in target proportions', () => {
    const plan = planPurchase(input([cat('p', { VOO: 60, BND: 40 })], { VOO: 100, BND: 50 }, { p: 1000 }, { wholeShares: true }));
    expect(plan.errors).toEqual([]);
    expect(orderMap(plan)).toEqual({ VOO: 6, BND: 8 });
    expect(plan.totals.spentUsd).toBeCloseTo(1000);
    expect(plan.categories[0].leftoverIls).toBeCloseTo(0);
  });

  it('converts ILS to USD including the conversion fee', () => {
    const plan = planPurchase({
      ...input([cat('p', { VOO: 100 })], { VOO: 1 }, { p: 1000 }),
      usdIls: 4,
      fxFeePercent: 0.25,
    });
    expect(plan.categories[0].budgetUsd).toBeCloseTo(1000 / (4 * 1.0025));
    expect(plan.totals.spentIls).toBeCloseTo(plan.totals.spentUsd * 4 * 1.0025);
    expect(plan.totals.spentIls).toBeCloseTo(1000);
  });

  it('meets the targets exactly when the budget covers the gaps (fractional shares)', () => {
    const c = cat('p', { A: 50, B: 30, C: 20 }, { A: 5, B: 1 });
    const plan = planPurchase(input([c], { A: 100, B: 100, C: 100 }, { p: 400 }));
    const after = plan.categories[0].after.positions.map((p) => p.weightPercent);
    expect(after[0]).toBeCloseTo(50);
    expect(after[1]).toBeCloseTo(30);
    expect(after[2]).toBeCloseTo(20);
  });

  it('never buys over-weight or non-target stocks', () => {
    const c = cat('p', { VOO: 50, BND: 50 }, { VOO: 7, AAPL: 3 });
    const plan = planPurchase(input([c], { VOO: 100, BND: 100, AAPL: 100 }, { p: 300 }));
    expect(sharesOf(plan, 'p')).toEqual({ BND: 3 });
  });

  it('merges the same stock from several categories into one order', () => {
    const plan = planPurchase(
      input([cat('pension', { VOO: 100 }), cat('kids', { VOO: 100 })], { VOO: 500 }, { pension: 300, kids: 300 }, { wholeShares: true }),
    );
    // Neither category can afford a share alone; together they buy one and own half each.
    expect(plan.orders).toEqual([{ ticker: 'VOO', shares: 1, priceUsd: 500, costUsd: 500 }]);
    expect(sharesOf(plan, 'pension').VOO).toBeCloseTo(0.5);
    expect(sharesOf(plan, 'kids').VOO).toBeCloseTo(0.5);
    expect(plan.categories[0].leftoverIls).toBeCloseTo(50);
  });

  it('uses leftovers to buy the extra whole share that helps balance most', () => {
    const plan = planPurchase(input([cat('p', { A: 50, B: 50 })], { A: 30, B: 70 }, { p: 100 }, { wholeShares: true }));
    expect(orderMap(plan)).toEqual({ A: 1, B: 1 });
    expect(plan.totals.spentUsd).toBeCloseTo(100);
  });

  it('does not buy an extra share that would make the balance worse', () => {
    // 1 share of A ($90) and nothing else fits; a second share would overshoot the target badly.
    const plan = planPurchase(input([cat('p', { A: 50, B: 50 }, { B: 1 })], { A: 90, B: 100 }, { p: 150 }, { wholeShares: true }));
    expect(orderMap(plan)).toEqual({ A: 1 });
  });

  it('keeps leftover cash rather than overshooting a target with an affordable extra share', () => {
    // A reaches its 50% target exactly with 50 shares; B ($1,000) is unaffordable. Another A share
    // would only push A above target, so the remaining $500 stays as cash.
    const plan = planPurchase(input([cat('p', { A: 50, B: 50 })], { A: 10, B: 1000 }, { p: 1000 }, { wholeShares: true }));
    expect(orderMap(plan)).toEqual({ A: 50 });
    expect(plan.categories[0].leftoverIls).toBeCloseTo(500);
  });

  it('respects the maximum number of different stocks', () => {
    const c = cat('p', { A: 40, B: 35, C: 25 });
    const one = planPurchase(input([c], { A: 1, B: 1, C: 1 }, { p: 1000 }, { maxTickers: 1 }));
    expect(Object.keys(orderMap(one))).toEqual(['A']);
    // A alone can only take its target value: 40% of 1000.
    expect(one.orders[0].costUsd).toBeCloseTo(400);
    const two = planPurchase(input([c], { A: 1, B: 1, C: 1 }, { p: 1000 }, { maxTickers: 2 }));
    expect(Object.keys(orderMap(two)).sort()).toEqual(['A', 'B']);
    expect(two.warnings.join(' ')).toMatch(/skipped this time: C/);
  });

  it('skips orders below the minimum and moves their money to other stocks', () => {
    const c = cat('p', { A: 90, B: 10 }, { A: 0, B: 0 });
    const plan = planPurchase(input([c], { A: 1, B: 1 }, { p: 1000 }, { minOrderUsd: 200 }));
    expect(Object.keys(orderMap(plan))).toEqual(['A']);
    expect(plan.orders[0].costUsd).toBeCloseTo(900);
    expect(plan.categories[0].leftoverIls).toBeCloseTo(100);
  });

  it('keeps a category’s money as cash when all its stocks are skipped', () => {
    const plan = planPurchase(
      input([cat('big', { A: 100 }), cat('small', { B: 100 })], { A: 10, B: 10 }, { big: 1000, small: 50 }, { minOrderUsd: 100 }),
    );
    expect(Object.keys(orderMap(plan))).toEqual(['A']);
    const small = plan.categories.find((c) => c.categoryId === 'small')!;
    expect(small.spentUsd).toBe(0);
    expect(small.leftoverIls).toBe(50);
    expect(plan.cashNotes!.some((n) => n.why === 'tooLittle' && n.text.startsWith('small:'))).toBe(true);
  });

  it('drops a whole-share order that rounding left below the minimum', () => {
    // Ideal: A $600, B $400. B at $300/share rounds to 1 share = $300 < $350 minimum.
    const plan = planPurchase(input([cat('p', { A: 60, B: 40 })], { A: 10, B: 300 }, { p: 1000 }, { wholeShares: true, minOrderUsd: 350 }));
    expect(plan.orders.every((o) => o.costUsd >= 350)).toBe(true);
    expect(orderMap(plan)).toEqual({ A: 60 });
  });

  // Found in review: the limits were decided on fractional amounts, before rounding to whole shares.
  it('gives a dropped stock another chance when the kept one cannot buy a single share', () => {
    const rate37 = (cats: Category[], prices: Record<string, number>, budgets: Record<string, number>, options: Partial<PlanOptions>) => ({
      ...input(cats, prices, budgets, { wholeShares: true, ...options }),
      usdIls: 3.7,
    });
    // VOO keeps the only slot but $500 can't buy a $550 share; BND can use the money instead.
    const a = planPurchase(rate37([cat('p', { VOO: 60, BND: 40 })], { VOO: 550, BND: 72 }, { p: 1850 }, { maxTickers: 1 }));
    expect(orderMap(a)).toEqual({ BND: 3 });
    expect(a.cashNotes).toEqual([]);

    const b = planPurchase(
      rate37([cat('p', { VOO: 40, VXUS: 30, BND: 30 })], { VOO: 550, VXUS: 65, BND: 72 }, { p: 2000 }, { maxTickers: 2 }),
    );
    expect(orderMap(b)).toEqual({ VXUS: 2, BND: 2 });
  });

  it('keeps a stock whose single share already meets the minimum order', () => {
    const plan = planPurchase(input([cat('p', { A: 90, B: 10 })], { A: 500, B: 150 }, { p: 900 }, { wholeShares: true, minOrderUsd: 100 }));
    expect(orderMap(plan)).toEqual({ A: 1, B: 1 });
  });

  it('never makes a category pay toward a stock it is already above target in', () => {
    const pension = cat('pension', { VOO: 100 });
    const kids = cat('kids', { VOO: 50, QQQ: 50 }, { VOO: 1 });
    const plan = planPurchase(input([pension, kids], { VOO: 500, QQQ: 480 }, { pension: 400, kids: 400 }, { wholeShares: true }));
    expect(sharesOf(plan, 'kids').VOO).toBeUndefined();
  });

  it('does not drop a fractional order for missing a fraction of a cent of the minimum', () => {
    const plan = planPurchase(input([cat('p', { VOO: 100 })], { VOO: 333.33 }, { p: 100 }, { minOrderUsd: 100 }));
    expect(plan.orders).toHaveLength(1);
    expect(plan.orders[0].costUsd).toBeCloseTo(100, 3);
  });

  it('spreads an excluded stock’s share over the category’s other stocks', () => {
    const c = cat('p', { A: 50, B: 30, C: 20 });
    const plan = planPurchase(input([c], { A: 1, B: 1, C: 1 }, { p: 1000 }, { excludeTickers: ['A'] }));
    // B and C keep their 30:20 proportion and take all the money.
    expect(orderMap(plan)).toEqual({ B: 600, C: 400 });
    expect(plan.categories[0].leftoverIls).toBeCloseTo(0);
    // The real targets are still what the weights are compared with.
    expect(plan.categories[0].after.positions.find((p) => p.ticker === 'A')!.targetPercent).toBe(50);
  });

  it('spends what is left on one more share when told to spend all, as near to the targets as it can', () => {
    // A is above its target and a share of B costs more than there is, so by default the money waits.
    const c = cat('p', { A: 10, B: 90 }, { A: 10 });
    const run = (o: object) => orderMap(planPurchase(input([c], { A: 100, B: 5000 }, { p: 950 }, { wholeShares: true, ...o })));
    expect(run({})).toEqual({});
    expect(run({ spendAll: true })).toEqual({ A: 9 });
  });

  it('keeps the money as cash when every stock of a category is excluded', () => {
    const plan = planPurchase(input([cat('p', { A: 100 }), cat('q', { B: 100 })], { A: 1, B: 1 }, { p: 100, q: 100 }, { excludeTickers: ['A'] }));
    expect(orderMap(plan)).toEqual({ B: 100 });
    expect(plan.categories[0].leftoverIls).toBe(100);
    expect(plan.cashNotes).toEqual([{ why: 'leftOut', categoryId: 'p', text: expect.stringMatching(/^p: all its stocks are skipped/) }]);
  });

  describe('fewest orders', () => {
    // A 50% / B 30% / C 20%; C is far above its target.
    const abc = (holdings: Record<string, number>) => cat('p', { A: 50, B: 30, C: 20 }, holdings);
    const prices = { A: 1, B: 1, C: 1 };

    it('fills the stock furthest below its target first, up to its target, then the next', () => {
      const c = abc({ A: 100, B: 100, C: 300 });
      // Final total 900: A is 350 short, B 170 short.
      expect(sharesOf(planPurchase(input([c], prices, { p: 400 }, { strategy: 'fewest' })), 'p')).toEqual({ A: 350, B: 50 });
      expect(sharesOf(planPurchase(input([c], prices, { p: 300 }, { strategy: 'fewest' })), 'p')).toEqual({ A: 300 });
      // Balancing spreads the same money over both.
      expect(Object.keys(sharesOf(planPurchase(input([c], prices, { p: 300 })), 'p'))).toEqual(['A', 'B']);
    });

    it('fills a group’s stocks one at a time too', () => {
      const c: Category = {
        ...cat('p', {}, { VOO: 600 }),
        targets: [
          { ticker: 'VOO', percent: 80 },
          { ticker: 'AMZN', percent: 10, group: 'Corp' },
          { ticker: 'TSLA', percent: 10, group: 'Corp' },
        ],
      };
      const plan = planPurchase(input([c], { VOO: 1, AMZN: 1, TSLA: 1 }, { p: 100 }, { strategy: 'fewest' }));
      expect(sharesOf(plan, 'p')).toEqual({ AMZN: 70, TSLA: 30 });
    });

    it('prefers one stock that can take all the money over a group that would need several', () => {
      // World (60%) is 1020 short in total, but each of its stocks only 340; BND alone is 890 short.
      const c: Category = {
        ...cat('p', {}, { NVDA: 3500 / 180, BND: 1100 / 72, VTI: 1650 / 300, VXUS: 1650 / 65, VEA: 1650 / 55 }),
        targets: [
          { ticker: 'NVDA', percent: 20 },
          { ticker: 'BND', percent: 20 },
          { ticker: 'VTI', percent: 20, group: 'World' },
          { ticker: 'VXUS', percent: 20, group: 'World' },
          { ticker: 'VEA', percent: 20, group: 'World' },
        ],
      };
      const prices = { NVDA: 180, BND: 72, VTI: 300, VXUS: 65, VEA: 55 };
      const buys = sharesOf(planPurchase(input([c], prices, { p: 400 }, { strategy: 'fewest' })), 'p');
      expect(Object.keys(buys)).toEqual(['BND']);
      expect(buys.BND * 72).toBeCloseTo(400, 3);
      const whole = planPurchase(input([c], prices, { p: 400 }, { strategy: 'fewest', wholeShares: true }));
      expect(orderMap(whole)).toEqual({ BND: 5 });
    });

    it('keeps whole-share leftovers as cash rather than opening another order', () => {
      // A is 275 short: 2 × $100 leaves $50, which won't buy another A.
      const c = abc({ A: 1, B: 10, C: 30 });
      const plan = planPurchase(input([c], { A: 100, B: 10, C: 10 }, { p: 250 }, { strategy: 'fewest', wholeShares: true }));
      expect(orderMap(plan)).toEqual({ A: 2 });
      expect(plan.categories[0].leftoverIls).toBeCloseTo(50, 9);
      expect(Object.keys(orderMap(planPurchase(input([c], { A: 100, B: 10, C: 10 }, { p: 250 }, { wholeShares: true }))))).toContain('B');
    });

    it('passes the money on when the stock furthest below target costs more than it', () => {
      // A is 300 short but one share costs 400, so B gets its 80 and the rest stays as cash.
      const c = abc({ B: 10, C: 30 });
      const plan = planPurchase(input([c], { A: 400, B: 10, C: 10 }, { p: 200 }, { strategy: 'fewest', wholeShares: true }));
      expect(orderMap(plan)).toEqual({ B: 8 });
      expect(plan.categories[0].leftoverIls).toBeCloseTo(120, 9);
    });
  });

  describe('groups of stocks', () => {
    // VOO 80%, "Corp" 20% split equally between AMZN and TSLA.
    const grouped = (holdings: Record<string, number>): Category => ({
      ...cat('p', {}, holdings),
      targets: [
        { ticker: 'VOO', percent: 80 },
        { ticker: 'AMZN', percent: 10, group: 'Corp' },
        { ticker: 'TSLA', percent: 10, group: 'Corp' },
      ],
    });

    it('buys nothing in a group that is already above its target, even a stock below its own', () => {
      // Corp holds 300 of a final 1100 (27%, target 20%); TSLA alone is at 0% (target 10%).
      const c = grouped({ VOO: 700, AMZN: 300 });
      expect(sharesOf(planPurchase(input([c], { VOO: 1, AMZN: 1, TSLA: 1 }, { p: 100 })), 'p')).toEqual({ VOO: 100 });
    });

    it('does not spend leftovers on a stock of a group that is above its target', () => {
      // 3 × VOO @ 30 leaves 10, which would buy 2 × TSLA @ 5 if TSLA were on its own.
      const c = grouped({ VOO: 20, AMZN: 300 });
      const plan = planPurchase(input([c], { VOO: 30, AMZN: 1, TSLA: 5 }, { p: 100 }, { wholeShares: true }));
      expect(orderMap(plan)).toEqual({ VOO: 3 });
    });

    it('balances the group as a whole, then gives its money to its stocks furthest below', () => {
      // Corp is 150 of a final 1000 (target 200): its 50 goes to TSLA, AMZN is already above its half.
      const c = grouped({ VOO: 800, AMZN: 150 });
      expect(sharesOf(planPurchase(input([c], { VOO: 1, AMZN: 1, TSLA: 1 }, { p: 50 })), 'p')).toEqual({ TSLA: 50 });
    });

    it('splits a group’s money by its stocks’ own targets when they differ', () => {
      const c: Category = {
        ...cat('p', {}, { VOO: 800 }),
        targets: [
          { ticker: 'VOO', percent: 80 },
          { ticker: 'AMZN', percent: 15, group: 'Corp' },
          { ticker: 'TSLA', percent: 5, group: 'Corp' },
        ],
      };
      const buys = sharesOf(planPurchase(input([c], { VOO: 1, AMZN: 1, TSLA: 1 }, { p: 200 })), 'p');
      expect(buys.AMZN).toBeCloseTo(150, 9);
      expect(buys.TSLA).toBeCloseTo(50, 9);
      expect(buys.VOO).toBeUndefined();
    });

    it('gives an excluded stock’s share to the rest of its group, counting what it already holds', () => {
      const prices = { VOO: 1, AMZN: 1, TSLA: 1 };
      const plan = planPurchase(input([grouped({ VOO: 800, AMZN: 100 })], prices, { p: 100 }, { excludeTickers: ['TSLA'] }));
      expect(sharesOf(plan, 'p')).toEqual({ AMZN: 100 });
      // TSLA's 200 still counts toward Corp's 220 target, so AMZN only gets the last 20.
      const plan2 = planPurchase(input([grouped({ VOO: 800, TSLA: 200 })], prices, { p: 100 }, { excludeTickers: ['TSLA'] }));
      const buys = sharesOf(plan2, 'p');
      expect(buys.VOO).toBeCloseTo(80, 9);
      expect(buys.AMZN).toBeCloseTo(20, 9);
    });
  });

  it('returns errors instead of orders for invalid input', () => {
    const c = cat('p', { A: 100 });
    expect(planPurchase({ ...input([c], { A: 1 }, { p: 10 }), usdIls: 0 }).errors).toHaveLength(1);
    expect(planPurchase(input([c], {}, { p: 10 })).errors[0]).toMatch(/no price for A/);
    expect(planPurchase(input([c], { A: 1 }, { p: -1 })).errors).toHaveLength(1);
    expect(planPurchase(input([c], { A: 1 }, { p: 10 }, { maxTickers: 0 })).errors).toHaveLength(1);
    const bad = planPurchase(input([c], {}, { p: 10 }));
    expect(bad.orders).toEqual([]);
    expect(bad.categories[0].leftoverIls).toBe(10);
  });

  it('ignores missing prices in categories that get no money', () => {
    const plan = planPurchase(input([cat('a', { A: 100 }), cat('b', { B: 100 })], { A: 10 }, { a: 100, b: 0 }));
    expect(plan.errors).toEqual([]);
    expect(orderMap(plan)).toEqual({ A: 10 });
  });

  it('warns about a category without targets and targets that do not add up', () => {
    const plan = planPurchase(input([cat('a', {}), cat('b', { B: 50 })], { B: 10 }, { a: 100, b: 100 }));
    expect(plan.warnings.join(' ')).toMatch(/a has no target stocks/);
    expect(plan.warnings.join(' ')).toMatch(/b: the targets add up to 50.00%/);
    expect(plan.categories[0].leftoverIls).toBe(100);
  });
});

describe('ledger', () => {
  const categories = [
    cat('pension', { VOO: 100 }, { VOO: 2 }, { cashIls: 100 }),
    cat('kids', { VOO: 50, BND: 50 }, {}, { cashIls: 0 }),
  ];
  const plan = planPurchase(input(categories, { VOO: 500, BND: 100 }, { pension: 700, kids: 600 }, { wholeShares: true }));
  const executed = {
    orders: plan.orders.map((o) => ({ ticker: o.ticker, shares: o.shares, priceUsd: o.priceUsd })),
    usdIls: 1,
    fxFeePercent: 0,
    date: '2026-10-23T12:00:00.000Z',
    newMoneyIls: { pension: 600, kids: 600 },
  };

  it('splits executed shares between categories exactly', () => {
    const tx = transactionFromPlan(plan, executed, 'tx1');
    for (const o of tx.orders) {
      const total = tx.allocations.filter((a) => a.ticker === o.ticker).reduce((s, a) => s + a.shares, 0);
      expect(total).toBeCloseTo(o.shares, 9);
    }
    expect(tx.cash.map((c) => c.categoryId).sort()).toEqual(['kids', 'pension']);
  });

  it('scales the split when fewer shares were bought than planned', () => {
    const tx = transactionFromPlan(plan, { ...executed, orders: [{ ticker: 'VOO', shares: 1, priceUsd: 510 }] }, 'tx2');
    expect(tx.orders).toEqual([{ ticker: 'VOO', shares: 1, priceUsd: 510 }]);
    expect(tx.allocations.reduce((s, a) => s + a.shares, 0)).toBeCloseTo(1, 9);
  });

  it('rejects tickers that are not in the plan and invalid numbers', () => {
    expect(() => transactionFromPlan(plan, { ...executed, orders: [{ ticker: 'QQQ', shares: 1, priceUsd: 1 }] }, 'x')).toThrow(/not part/);
    expect(() => transactionFromPlan(plan, { ...executed, orders: [{ ticker: 'VOO', shares: 1, priceUsd: 0 }] }, 'x')).toThrow(/price/);
    expect(() => transactionFromPlan(plan, { ...executed, usdIls: 0 }, 'x')).toThrow(/exchange rate/);
  });

  it('records a stock that was not in the plan for the chosen category', () => {
    const tx = transactionFromPlan(
      plan,
      { ...executed, orders: [...executed.orders, { ticker: 'qqq', shares: 2, priceUsd: 500, categoryId: 'kids' }] },
      'tx3',
    );
    expect(tx.orders.at(-1)).toEqual({ ticker: 'QQQ', shares: 2, priceUsd: 500 });
    expect(tx.allocations.filter((a) => a.ticker === 'QQQ')).toEqual([
      { categoryId: 'kids', ticker: 'QQQ', shares: 2, costUsd: 1000, priceUsd: 500 },
    ]);
    const kidsSpent = tx.allocations.filter((a) => a.categoryId === 'kids').reduce((s, a) => s + a.costUsd, 0);
    expect(tx.cash.find((c) => c.categoryId === 'kids')!.spentIls).toBeCloseTo(kidsSpent, 2);
    expect(() => transactionFromPlan(plan, { ...executed, orders: [{ ticker: 'QQQ', shares: 1, priceUsd: 1 }] }, 'x')).toThrow(
      /choose which category/,
    );
  });

  it('applies and reverts holdings and cash', () => {
    const tx = transactionFromPlan(plan, executed, 'tx1');
    const applied = applyTransaction(categories, tx);
    const pension = applied.find((c) => c.id === 'pension')!;
    const boughtVoo = tx.allocations.filter((a) => a.categoryId === 'pension').reduce((s, a) => s + a.shares, 0);
    expect(pension.holdings.VOO).toBeCloseTo(2 + boughtVoo, 9);
    const spent = tx.cash.find((c) => c.categoryId === 'pension')!.spentIls;
    expect(pension.cashIls).toBeCloseTo(100 + 600 - spent, 6);
    expect(categories[0].holdings.VOO).toBe(2); // input untouched

    const reverted = revertTransaction(applied, tx);
    expect(reverted[0].holdings).toEqual({ VOO: 2 });
    expect(reverted[0].cashIls).toBeCloseTo(100, 6);
    expect(reverted[1].holdings).toEqual({});
    expect(reverted[1].cashIls).toBeCloseTo(0, 6);
  });

  it('leaves exactly 0 cash when a category spends its whole budget', () => {
    // Three categories share one whole share, so each gets an awkward fraction of it.
    const cats = [cat('a', { X: 100 }), cat('b', { X: 100 }), cat('c', { X: 100 })];
    const p = planPurchase(input(cats, { X: 30 }, { a: 10, b: 10, c: 10 }, { wholeShares: true }));
    expect(p.orders).toEqual([{ ticker: 'X', shares: 1, priceUsd: 30, costUsd: 30 }]);
    const tx = transactionFromPlan(
      p,
      { orders: [{ ticker: 'X', shares: 1, priceUsd: 30 }], usdIls: 1, fxFeePercent: 0, date: 'd', newMoneyIls: { a: 10, b: 10, c: 10 } },
      't',
    );
    const after = applyTransaction(cats, tx);
    expect(after.map((c) => c.cashIls)).toEqual([0, 0, 0]);
    expect(after.reduce((s, c) => s + c.holdings.X, 0)).toBeCloseTo(1, 9);
  });

  it('charges each category exactly its part of an expensive share, not a rounded one', () => {
    // 1 share of $3,000 split three ways at 3.7: each category's ₪3,700 is spent exactly.
    const cats = [cat('a', { X: 100 }), cat('b', { X: 100 }), cat('c', { X: 100 })];
    const budgets = { a: 3700, b: 3700, c: 3700 };
    const p = planPurchase({ ...input(cats, { X: 3000 }, budgets, { wholeShares: true }), usdIls: 3.7 });
    expect(p.orders).toEqual([{ ticker: 'X', shares: 1, priceUsd: 3000, costUsd: 3000 }]);
    const tx = transactionFromPlan(
      p,
      { orders: [{ ticker: 'X', shares: 1, priceUsd: 3000 }], usdIls: 3.7, fxFeePercent: 0, date: 'd', newMoneyIls: budgets },
      't',
    );
    expect(tx.cash.map((c) => c.spentIls)).toEqual([3700, 3700, 3700]);
    expect(applyTransaction(cats, tx).map((c) => c.cashIls)).toEqual([0, 0, 0]);
    expect(tx.allocations.reduce((s, a) => s + a.shares, 0)).toBeCloseTo(1, 9);
  });

  it('never leaves negative shares when reverting', () => {
    const tx = transactionFromPlan(plan, executed, 'tx1');
    const edited = applyTransaction(categories, tx).map((c) => ({ ...c, holdings: {} }));
    expect(revertTransaction(edited, tx).every((c) => Object.keys(c.holdings).length === 0)).toBe(true);
  });
});

describe('transactionFromBuy', () => {
  const buyers = [cat('a', {}, {}, { cashIls: 100 }), cat('b', {}, {}, { cashIls: -50 }), cat('c', {}, {}, { cashIls: 9999 })];
  const buy = { ticker: 'x', shares: { a: 1, b: 2, c: 0 }, priceUsd: 50, usdIls: 4, fxFeePercent: 1, fromCash: true, date: '2026-10-29T10:00:00.000Z' };

  it('pays from the cash as far as it goes, and never takes it below what it was or 0', () => {
    const tx = transactionFromBuy(buyers, buy, 't');
    expect(tx.orders).toEqual([{ ticker: 'X', shares: 3, priceUsd: 50 }]);
    // $50 a share at 4 plus 1%: ₪202. "a" has ₪100 of it; "b" is overspent, so all of it was new money.
    expect(tx.cash).toEqual([
      { categoryId: 'a', newMoneyIls: 102, spentIls: 202 },
      { categoryId: 'b', newMoneyIls: 404, spentIls: 404 },
    ]);
    const after = applyTransaction(buyers, tx);
    expect(after.map((c) => c.cashIls)).toEqual([0, -50, 9999]);
    expect(after.map((c) => c.holdings.X)).toEqual([1, 2, undefined]);
    expect(revertTransaction(after, tx)).toEqual(buyers);
  });

  it('changes no cash when it was all new money', () => {
    const after = applyTransaction(buyers, transactionFromBuy(buyers, { ...buy, fromCash: false }, 't'));
    expect(after.map((c) => c.cashIls)).toEqual([100, -50, 9999]);
  });

  it('refuses what cannot be a purchase', () => {
    const make = (patch: Partial<typeof buy>) => () => transactionFromBuy(buyers, { ...buy, ...patch }, 't');
    expect(make({ ticker: ' ' })).toThrow();
    expect(make({ priceUsd: 0 })).toThrow();
    expect(make({ usdIls: 0 })).toThrow();
    expect(make({ fxFeePercent: -1 })).toThrow();
    expect(make({ shares: { a: 0, b: 0, c: 0 } })).toThrow();
    expect(make({ shares: { a: -1, b: 1, c: 0 } })).toThrow();
    expect(() => transactionFromBuy([], buy, 't')).toThrow('no longer exists');
  });
});

describe('transactionFromSale', () => {
  const categories = [
    cat('pension', { VOO: 100 }, { VOO: 2 }, { cashIls: 100 }),
    cat('kids', { VOO: 50, BND: 50 }, { VOO: 0.7, BND: 3 }, { cashIls: 0 }),
  ];
  const sale = { ticker: 'voo', shares: { pension: 1.3, kids: 0.7 }, priceUsd: 500, usdIls: 3.7, fxFeePercent: 1, date: 'd' };

  it('takes the shares away and adds the money, less the fee, to the cash; undoing puts both back', () => {
    const tx = transactionFromSale(categories, sale, 's1');
    expect(tx).toMatchObject({ id: 's1', kind: 'sale', orders: [{ ticker: 'VOO', shares: 2, priceUsd: 500 }] });
    // 2 × $500 × 3.7 × 0.99
    expect(tx.cash).toEqual([
      { categoryId: 'pension', newMoneyIls: 0, spentIls: -2380.95 },
      { categoryId: 'kids', newMoneyIls: 0, spentIls: -1282.05 },
    ]);
    const after = applyTransaction(categories, tx);
    expect(after.map((c) => c.holdings)).toEqual([{ VOO: 0.7 }, { BND: 3 }]);
    expect(after.map((c) => c.cashIls)).toEqual([2480.95, 1282.05]);
    expect(categories[0].holdings.VOO).toBe(2); // input untouched
    const undone = revertTransaction(after, tx);
    expect(undone.map((c) => [c.holdings, c.cashIls])).toEqual(categories.map((c) => [c.holdings, c.cashIls]));
  });

  it('splits what was really received to the agora', () => {
    const three = ['a', 'b', 'c'].map((id) => cat(id, { X: 100 }, { X: 1 }));
    const tx = transactionFromSale(three, { ...sale, ticker: 'X', shares: { a: 1, b: 1, c: 1 }, receivedIls: 100 }, 's');
    expect(tx.cash.map((c) => c.spentIls)).toEqual([-33.34, -33.33, -33.33]);
    expect(transactionFromSale(three, { ...sale, ticker: 'X', shares: { a: 1 }, receivedIls: 0 }, 's').cash).toEqual([]);
  });

  it('rejects more than is owned and invalid numbers', () => {
    const sell = (patch: Partial<typeof sale> & { receivedIls?: number }) => () => transactionFromSale(categories, { ...sale, ...patch }, 'x');
    expect(sell({ shares: { pension: 0, kids: 0.8 } })).toThrow('kids has only 0.7 VOO.');
    expect(sell({ shares: { pension: 0, kids: 0 } })).toThrow(/how many shares/);
    expect(sell({ shares: { pension: -1, kids: 0 } })).toThrow(/0 or more/);
    expect(sell({ priceUsd: 0 })).toThrow(/price/);
    expect(sell({ usdIls: 0 })).toThrow(/exchange rate/);
    expect(sell({ receivedIls: -1 })).toThrow(/received/);
  });

  it('stays a sale when its categories are merged, and can still be undone', () => {
    const tx = transactionFromSale(categories, sale, 's1');
    const r = mergeCategories(applyTransaction(categories, tx), [tx], { keepId: 'pension', absorbId: 'kids' });
    expect(r.transactions[0]).toMatchObject({ kind: 'sale', cash: [{ categoryId: 'pension', newMoneyIls: 0, spentIls: -3663 }] });
    const [undone] = revertTransaction(r.categories, r.transactions[0]);
    expect(undone.holdings).toEqual({ VOO: 2.7, BND: 3 });
    expect(undone.cashIls).toBe(100);
  });
});

describe('roundWeights', () => {
  const targets = [
    { ticker: 'GLD', percent: 25 },
    { ticker: 'VT', percent: 18.75, group: 'Global' },
    { ticker: 'VTI', percent: 18.75, group: 'Global' },
    { ticker: 'MXWO.L', percent: 33.75, group: 'Global' },
    { ticker: 'MXFS.L', percent: 3.75, group: 'Global' },
  ];
  it('gives a skipped grouped stock’s share to the rest of its group', () => {
    const { weights } = roundWeights(targets, new Set(['MXWO.L', 'MXFS.L']));
    expect(weights.get('VT')).toBeCloseTo(0.375, 10);
    expect(weights.get('VTI')).toBeCloseTo(0.375, 10);
    expect(weights.get('GLD')).toBeCloseTo(0.25, 10);
  });
  it('scales everything up for a skipped single stock', () => {
    const { weights } = roundWeights(targets, new Set(['GLD']));
    expect(weights.get('VTI')).toBeCloseTo(0.25, 10);
    expect(weights.get('MXWO.L')).toBeCloseTo(0.45, 10);
  });
});
