import type { Category, Transaction } from '../types';

/** What one recorded purchase meant for one category. */
export interface CategoryPurchaseRow {
  txId: string;
  /** ISO timestamp of the purchase. */
  date: string;
  note?: string;
  /** New money given to the category (ILS). */
  newMoneyIls: number;
  /** USD/ILS rate of the purchase. */
  usdIls: number;
  /** The new money in dollars at that rate (no fee). */
  newMoneyUsd: number;
  /** Shares this category got of each ticker, with the price paid. */
  buys: Record<string, { shares: number; priceUsd: number; costUsd: number }>;
  spentUsd: number;
  /** Including the conversion fee. */
  spentIls: number;
}

/** What one recorded sale meant for one category. */
export interface CategorySaleRow {
  txId: string;
  /** ISO timestamp of the sale. */
  date: string;
  note?: string;
  /** What the category sold (one stock per sale). */
  sold: { ticker: string; shares: number; priceUsd: number }[];
  soldUsd: number;
  /** What reached the category's cash. */
  receivedIls: number;
}

export interface CategoryPurchaseSummary {
  /** Columns: the category's target tickers first, then any other ticker it bought. */
  tickers: string[];
  /** Oldest first. */
  rows: CategoryPurchaseRow[];
  /** Oldest first. */
  sales: CategorySaleRow[];
  totals: {
    newMoneyIls: number;
    newMoneyUsd: number;
    shares: Record<string, number>;
    /** Average price paid per ticker (USD). */
    avgPriceUsd: Record<string, number>;
    spentUsd: number;
    spentIls: number;
    /** What its sales brought in (ILS). */
    receivedIls: number;
    /** New money and money from sales that wasn't spent on these purchases (ILS / USD). */
    leftoverIls: number;
    leftoverUsd: number;
  };
}

/** A category's history in spreadsheet form: one row per recorded purchase and per sale, plus totals. */
export function categoryPurchaseSummary(category: Category, transactions: Transaction[]): CategoryPurchaseSummary {
  const rows: CategoryPurchaseRow[] = [];
  const sales: CategorySaleRow[] = [];
  /** What the sales brought in, in the dollars it buys (like `newMoneyUsd`). */
  let receivedUsd = 0;
  for (const tx of transactions) {
    const allocations = tx.allocations.filter((a) => a.categoryId === category.id);
    const cash = tx.cash.find((c) => c.categoryId === category.id);
    if (allocations.length === 0 && !cash) continue;

    if (tx.kind === 'sale') {
      const receivedIls = 0 - (cash?.spentIls ?? 0);
      receivedUsd += receivedIls / (tx.usdIls * (1 + tx.fxFeePercent / 100));
      sales.push({
        txId: tx.id,
        date: tx.date,
        ...(tx.note ? { note: tx.note } : {}),
        sold: allocations.map((a) => ({ ticker: a.ticker, shares: a.shares, priceUsd: a.priceUsd ?? tx.orders.find((o) => o.ticker === a.ticker)?.priceUsd ?? 0 })),
        soldUsd: allocations.reduce((s, a) => s + a.costUsd, 0),
        receivedIls,
      });
      continue;
    }

    const buys: CategoryPurchaseRow['buys'] = {};
    for (const a of allocations) {
      const b = (buys[a.ticker] ??= { shares: 0, priceUsd: 0, costUsd: 0 });
      b.shares += a.shares;
      b.costUsd += a.costUsd;
    }
    // The price paid comes from each part's order (cost / shares can be a fraction of a cent off, as a
    // category's cost is its exact part of an order while its shares are rounded to 6 decimals).
    // Purchases recorded before the price was kept use the average of the orders for the stock.
    for (const [ticker, b] of Object.entries(buys)) {
      const orders = tx.orders.filter((o) => o.ticker === ticker);
      const n = orders.reduce((s, o) => s + o.shares, 0);
      const ordersPrice =
        n > 0 ? orders.reduce((s, o) => s + o.shares * o.priceUsd, 0) / n : b.shares > 0 ? b.costUsd / b.shares : 0;
      const parts = allocations.filter((a) => a.ticker === ticker);
      b.priceUsd = b.shares > 0 ? parts.reduce((s, a) => s + a.shares * (a.priceUsd ?? ordersPrice), 0) / b.shares : ordersPrice;
    }
    const newMoneyIls = cash?.newMoneyIls ?? 0;
    rows.push({
      txId: tx.id,
      date: tx.date,
      ...(tx.note ? { note: tx.note } : {}),
      newMoneyIls,
      usdIls: tx.usdIls,
      // What the money buys in dollars after the conversion fee, like `spentUsd`, so the two compare.
      newMoneyUsd: newMoneyIls / (tx.usdIls * (1 + tx.fxFeePercent / 100)),
      buys,
      spentUsd: allocations.reduce((s, a) => s + a.costUsd, 0),
      spentIls: cash?.spentIls ?? 0,
    });
  }
  // Stable sort: purchases on the same day stay in the order they were recorded.
  rows.sort((a, b) => a.date.localeCompare(b.date));
  sales.sort((a, b) => a.date.localeCompare(b.date));

  const bought = new Set(rows.flatMap((r) => Object.keys(r.buys)));
  const targetTickers = category.targets.map((t) => t.ticker);
  const tickers = [...targetTickers, ...[...bought].filter((t) => !targetTickers.includes(t)).sort()];

  const shares: Record<string, number> = {};
  const avgPriceUsd: Record<string, number> = {};
  for (const t of tickers) {
    const n = rows.reduce((s, r) => s + (r.buys[t]?.shares ?? 0), 0);
    const paid = rows.reduce((s, r) => s + (r.buys[t] ? r.buys[t].shares * r.buys[t].priceUsd : 0), 0);
    shares[t] = n;
    if (n > 0) avgPriceUsd[t] = paid / n;
  }
  const sum = (f: (r: CategoryPurchaseRow) => number) => rows.reduce((s, r) => s + f(r), 0);
  const newMoneyIls = sum((r) => r.newMoneyIls);
  const newMoneyUsd = sum((r) => r.newMoneyUsd);
  const spentUsd = sum((r) => r.spentUsd);
  const spentIls = sum((r) => r.spentIls);
  const receivedIls = sales.reduce((s, r) => s + r.receivedIls, 0);

  return {
    tickers,
    rows,
    sales,
    totals: {
      newMoneyIls,
      newMoneyUsd,
      shares,
      avgPriceUsd,
      spentUsd,
      spentIls,
      receivedIls,
      leftoverIls: newMoneyIls + receivedIls - spentIls,
      leftoverUsd: newMoneyUsd + receivedUsd - spentUsd,
    },
  };
}
