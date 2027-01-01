import type { Id } from '../types';
import { planPurchase } from './plan';
import type { Bought, PlanInput, PlanResult, PlannedBuy } from './types';

const SAME = 1e-9;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

/**
 * The plan, when some shares were already bought this round. As long as the plan buys at least those, at the price
 * that was paid, it is the plan itself. When it would buy fewer of a stock, or its price changed since, the shares
 * that were bought stay as they are, what they cost is taken off the money, and only what is left is planned.
 * See docs/CALCULATION.md, "Planning around what was bought".
 */
export function planAround(input: PlanInput, bought: Bought[]): PlanResult {
  const plain = planPurchase(input);
  if (plain.errors.length > 0) return plain;
  /** Bought at another price than today's: what was paid counts. */
  const otherPrice = (b: Bought) => Math.abs(b.priceUsd / (input.prices[b.ticker] ?? b.priceUsd) - 1) > 1e-6;
  let fixed = bought.filter(otherPrice);
  let result = fixed.length > 0 ? planRest(input, plain, fixed) : plain;
  // Each round settles at least one more stock, since settling one can leave too little for another.
  for (;;) {
    const planned = new Map(result.orders.map((o) => [o.ticker, o.shares]));
    const short = bought.filter((b) => !fixed.includes(b) && (planned.get(b.ticker) ?? 0) < b.shares - SAME);
    if (short.length === 0) return result;
    fixed = [...fixed, ...short];
    result = planRest(input, plain, fixed);
  }
}

function planRest(input: PlanInput, plain: PlanResult, fixed: Bought[]): PlanResult {
  const rate = input.usdIls * (1 + input.fxFeePercent / 100);
  const costIls = (id: Id) => sum(fixed.map((b) => (b.split[id] ?? 0) * b.priceUsd)) * rate;
  const left = input.categories.map((c) => (input.budgetsIls[c.id] ?? 0) - costIls(c.id));
  // A category that spent more than it gets now: the others keep that much back, so that what is still bought
  // never costs more than there is.
  const over = sum(left.map((x) => Math.max(0, -x)));
  const room = sum(left.map((x) => Math.max(0, x)));
  const { maxTickers } = input.options;
  const more = maxTickers === null ? null : maxTickers - fixed.length;
  const share = room > 0 && (more === null || more > 0) ? Math.max(0, 1 - over / room) : 0;
  const rest = planPurchase({
    ...input,
    categories: input.categories.map((c) => {
      const holdings = { ...c.holdings };
      for (const b of fixed) if (b.split[c.id]) holdings[b.ticker] = (holdings[b.ticker] ?? 0) + b.split[c.id];
      return { ...c, holdings };
    }),
    budgetsIls: Object.fromEntries(input.categories.map((c, i) => [c.id, Math.max(0, left[i]) * share])),
    options: { ...input.options, maxTickers: more === null ? null : Math.max(1, more) },
  });

  const orders = new Map(rest.orders.map((o) => [o.ticker, o]));
  for (const b of fixed) {
    const extra = orders.get(b.ticker);
    orders.set(b.ticker, {
      ticker: b.ticker,
      shares: b.shares + (extra?.shares ?? 0),
      // (with more to buy, the price to buy them at)
      priceUsd: extra?.priceUsd ?? b.priceUsd,
      costUsd: b.shares * b.priceUsd + (extra?.costUsd ?? 0),
    });
  }
  const categories = rest.categories.map((c, i) => {
    const buys = new Map<string, PlannedBuy>(c.buys.map((x) => [x.ticker, x]));
    for (const b of fixed) {
      const shares = b.split[c.categoryId] ?? 0;
      if (!(shares > 0)) continue;
      const extra = buys.get(b.ticker);
      buys.set(b.ticker, {
        ticker: b.ticker,
        shares: shares + (extra?.shares ?? 0),
        costUsd: shares * b.priceUsd + (extra?.costUsd ?? 0),
      });
    }
    const list = [...buys.values()].sort((a, b) => b.costUsd - a.costUsd || a.ticker.localeCompare(b.ticker));
    const spentUsd = sum(list.map((x) => x.costUsd));
    const { budgetIls, budgetUsd, before } = plain.categories[i];
    return {
      ...c,
      budgetIls,
      budgetUsd,
      before,
      buys: list,
      spentUsd,
      spentIls: spentUsd * rate,
      leftoverIls: budgetIls - spentUsd * rate,
    };
  });
  const spentUsd = sum(categories.map((c) => c.spentUsd));
  const bought = new Set(fixed.flatMap((b) => Object.keys(b.split)));
  return {
    orders: [...orders.values()].sort((a, b) => b.costUsd - a.costUsd || a.ticker.localeCompare(b.ticker)),
    categories,
    totals: {
      budgetIls: plain.totals.budgetIls,
      spentUsd,
      spentIls: spentUsd * rate,
      leftoverIls: sum(categories.map((c) => c.leftoverIls)),
    },
    warnings: rest.warnings,
    // (the amounts in these are of the money that was left)
    cashNotes: share === 1 ? rest.cashNotes?.filter((n) => !bought.has(n.categoryId)) : [],
    errors: rest.errors,
    around: fixed.map((b) => b.ticker).sort(),
  };
}
