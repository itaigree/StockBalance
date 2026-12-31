import type { Category, Transaction, TransactionAllocation, TransactionCategoryCash } from '../types';
import { normalizeTicker } from '../lib/format';
import { apportion } from './apportion';
import type { ExecutedBuy, ExecutedPurchase, ExecutedSale, PlanResult } from './types';

const SHARE_DECIMALS = 6;

/** Build a transaction from a plan and what was actually executed. See docs/CALCULATION.md. */
export function transactionFromPlan(plan: PlanResult, executed: ExecutedPurchase, id: string): Transaction {
  if (!(Number.isFinite(executed.usdIls) && executed.usdIls > 0)) throw new Error('The exchange rate must be more than 0.');
  if (!(Number.isFinite(executed.fxFeePercent) && executed.fxFeePercent >= 0)) {
    throw new Error('The conversion fee must be 0 or more.');
  }
  const rate = executed.usdIls * (1 + executed.fxFeePercent / 100);
  const planned = new Set(plan.orders.map((o) => o.ticker));

  const orders: Transaction['orders'] = [];
  const allocations: TransactionAllocation[] = [];
  for (const o of executed.orders) {
    const ticker = normalizeTicker(o.ticker);
    if (!ticker) throw new Error('A stock is missing its ticker.');
    if (o.categoryId === undefined && !planned.has(ticker)) {
      throw new Error(`${ticker} is not part of this plan; choose which category it is for.`);
    }
    if (!(Number.isFinite(o.shares) && o.shares >= 0)) throw new Error(`${ticker}: the number of shares must be 0 or more.`);
    if (o.shares === 0) continue;
    if (!(Number.isFinite(o.priceUsd) && o.priceUsd > 0)) throw new Error(`${ticker}: the price must be more than 0.`);

    const owners =
      o.categoryId !== undefined
        ? [{ id: o.categoryId, shares: 1 }]
        : plan.categories
            .map((c) => ({ id: c.categoryId, shares: c.buys.find((b) => b.ticker === ticker)?.shares ?? 0 }))
            .filter((c) => c.shares > 0);
    if (owners.length === 0) throw new Error(`${ticker}: no category planned to buy it.`);
    const split = apportion(o.shares, owners.map((c) => c.shares), SHARE_DECIMALS);
    const weight = owners.reduce((s, c) => s + c.shares, 0);
    owners.forEach((c, i) => {
      if (split[i] > 0) {
        // The cost follows the exact proportion, not the shares rounded to 6 decimals, so a category
        // that spends its whole budget isn't charged a fraction of an agora more than it has.
        const costUsd = ((o.shares * c.shares) / weight) * o.priceUsd;
        allocations.push({ categoryId: c.id, ticker, shares: split[i], costUsd, priceUsd: o.priceUsd });
      }
    });
    orders.push({ ticker, shares: o.shares, priceUsd: o.priceUsd });
  }

  const ids = [
    ...new Set([
      ...plan.categories.map((c) => c.categoryId),
      ...Object.keys(executed.newMoneyIls),
      ...allocations.map((a) => a.categoryId),
    ]),
  ];
  const cash: TransactionCategoryCash[] = [];
  for (const categoryId of ids) {
    const newMoneyIls = executed.newMoneyIls[categoryId] ?? 0;
    if (!Number.isFinite(newMoneyIls)) throw new Error('A category amount is invalid.');
    const spentUsd = allocations.filter((a) => a.categoryId === categoryId).reduce((s, a) => s + a.costUsd, 0);
    // Money is kept in whole agorot, so a category that spends its whole budget ends at exactly 0.
    const spentIls = roundTo(spentUsd * rate, 2);
    if (newMoneyIls !== 0 || spentIls !== 0) cash.push({ categoryId, newMoneyIls, spentIls });
  }

  const note = executed.note?.trim();
  return {
    id,
    date: executed.date,
    usdIls: executed.usdIls,
    fxFeePercent: executed.fxFeePercent,
    orders,
    allocations,
    cash,
    ...(note ? { note } : {}),
  };
}

/**
 * Build a transaction from shares that were bought without a plan: each category pays for the shares
 * it got, from its cash or with new money. See docs/CALCULATION.md, "Recording a purchase made without
 * a plan".
 */
export function transactionFromBuy(categories: Category[], buy: ExecutedBuy, id: string): Transaction {
  const ticker = normalizeTicker(buy.ticker);
  if (!ticker) throw new Error('Choose the stock that was bought.');
  if (!(Number.isFinite(buy.priceUsd) && buy.priceUsd > 0)) throw new Error(`${ticker}: the price must be more than 0.`);
  if (!(Number.isFinite(buy.usdIls) && buy.usdIls > 0)) throw new Error('The exchange rate must be more than 0.');
  if (!(Number.isFinite(buy.fxFeePercent) && buy.fxFeePercent >= 0)) throw new Error('The conversion fee must be 0 or more.');

  const got: { category: Category; shares: number }[] = [];
  for (const [categoryId, shares] of Object.entries(buy.shares)) {
    if (!(Number.isFinite(shares) && shares >= 0)) throw new Error(`${ticker}: the number of shares must be 0 or more.`);
    if (shares === 0) continue;
    const category = categories.find((c) => c.id === categoryId);
    if (!category) throw new Error('A category of this purchase no longer exists.');
    got.push({ category, shares });
  }
  if (got.length === 0) throw new Error('Enter how many shares were bought.');

  const rate = buy.usdIls * (1 + buy.fxFeePercent / 100);
  const note = buy.note?.trim();
  return {
    id,
    date: buy.date,
    usdIls: buy.usdIls,
    fxFeePercent: buy.fxFeePercent,
    orders: [
      {
        ticker,
        shares: roundTo(
          got.reduce((s, x) => s + x.shares, 0),
          9,
        ),
        priceUsd: buy.priceUsd,
      },
    ],
    allocations: got.map(({ category, shares }) => ({
      categoryId: category.id,
      ticker,
      shares,
      costUsd: shares * buy.priceUsd,
      priceUsd: buy.priceUsd,
    })),
    cash: got.map(({ category, shares }) => {
      const spentIls = roundTo(shares * buy.priceUsd * rate, 2);
      const fromCash = buy.fromCash ? Math.min(spentIls, Math.max(0, roundTo(category.cashIls, 2))) : 0;
      return { categoryId: category.id, newMoneyIls: roundTo(spentIls - fromCash, 2), spentIls };
    }),
    ...(note ? { note } : {}),
  };
}

/**
 * Build a transaction from shares that were sold. What was received goes to the cash of the
 * categories that sold, in proportion to their shares. See docs/CALCULATION.md, "Recording a sale".
 */
export function transactionFromSale(categories: Category[], sale: ExecutedSale, id: string): Transaction {
  const ticker = normalizeTicker(sale.ticker);
  if (!ticker) throw new Error('Choose the stock that was sold.');
  if (!(Number.isFinite(sale.priceUsd) && sale.priceUsd > 0)) throw new Error(`${ticker}: the price must be more than 0.`);
  if (!(Number.isFinite(sale.usdIls) && sale.usdIls > 0)) throw new Error('The exchange rate must be more than 0.');
  if (!(Number.isFinite(sale.fxFeePercent) && sale.fxFeePercent >= 0 && sale.fxFeePercent <= 100)) {
    throw new Error('The conversion fee must be between 0 and 100.');
  }
  if (sale.receivedIls !== undefined && !(Number.isFinite(sale.receivedIls) && sale.receivedIls >= 0)) {
    throw new Error('The money received must be 0 or more.');
  }

  const sold: { categoryId: string; shares: number }[] = [];
  for (const [categoryId, shares] of Object.entries(sale.shares)) {
    if (!(Number.isFinite(shares) && shares >= 0)) throw new Error(`${ticker}: the number of shares must be 0 or more.`);
    if (shares === 0) continue;
    const category = categories.find((c) => c.id === categoryId);
    if (!category) throw new Error('A category of this sale no longer exists.');
    const have = category.holdings[ticker] ?? 0;
    if (shares > have + 1e-9) throw new Error(`${category.name} has only ${have} ${ticker}.`);
    sold.push({ categoryId, shares });
  }
  if (sold.length === 0) throw new Error('Enter how many shares were sold.');

  const total = roundTo(
    sold.reduce((s, x) => s + x.shares, 0),
    9,
  );
  const receivedIls = sale.receivedIls ?? total * sale.priceUsd * sale.usdIls * (1 - sale.fxFeePercent / 100);
  // In whole agorot that add up to what was received.
  const parts = apportion(receivedIls, sold.map((x) => x.shares), 2);
  const note = sale.note?.trim();
  return {
    id,
    kind: 'sale',
    date: sale.date,
    usdIls: sale.usdIls,
    fxFeePercent: sale.fxFeePercent,
    orders: [{ ticker, shares: total, priceUsd: sale.priceUsd }],
    allocations: sold.map((x) => ({ ...x, ticker, costUsd: x.shares * sale.priceUsd, priceUsd: sale.priceUsd })),
    cash: sold.flatMap((x, i) => (parts[i] > 0 ? [{ categoryId: x.categoryId, newMoneyIls: 0, spentIls: -parts[i] }] : [])),
    ...(note ? { note } : {}),
  };
}

/** Add a transaction's shares (a sale takes them away) and cash effect to the categories (returns new objects; input untouched). */
export function applyTransaction(categories: Category[], tx: Transaction): Category[] {
  return update(categories, tx, 1);
}

/** Undo `applyTransaction`. Categories that no longer exist are skipped. */
export function revertTransaction(categories: Category[], tx: Transaction): Category[] {
  return update(categories, tx, -1);
}

function update(categories: Category[], tx: Transaction, sign: 1 | -1): Category[] {
  const shareSign = tx.kind === 'sale' ? -sign : sign;
  return categories.map((c) => {
    const allocations = tx.allocations.filter((a) => a.categoryId === c.id);
    const cash = tx.cash.filter((x) => x.categoryId === c.id);
    if (allocations.length === 0 && cash.length === 0) return c;

    const holdings = { ...c.holdings };
    for (const a of allocations) {
      const next = roundTo((holdings[a.ticker] ?? 0) + shareSign * a.shares, 9);
      // Shares can't go negative (e.g. the holding was edited by hand after the purchase).
      if (next <= 0) delete holdings[a.ticker];
      else holdings[a.ticker] = next;
    }
    const cashDelta = roundTo(cash.reduce((s, x) => s + x.newMoneyIls - x.spentIls, 0), 2);
    return { ...c, holdings, cashIls: roundTo(c.cashIls + sign * cashDelta, 2) };
  });
}

function roundTo(n: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
}
