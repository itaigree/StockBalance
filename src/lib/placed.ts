/*
 * Orders ticked as placed in the broker. A tick is a fact about the broker account, not about the plan: it
 * is kept as the stock and the number of shares it had then ("BND@22"), so it still counts after the plan
 * changes. A later tick of the same stock is for all of it ("BND@24": the 22 from before and 2 more).
 */

const SAME = 1e-9;

/** An order as placed: the stock and its number of shares. */
export function orderKey(o: { ticker: string; shares: number }): string {
  return `${o.ticker}@${o.shares}`;
}

const tickerOf = (key: string) => key.slice(0, key.lastIndexOf('@'));

/** How many shares of each stock were placed, by its last tick. */
export function placedShares(placed: string[]): Map<string, number> {
  return new Map(placed.map((key) => [tickerOf(key), Number(key.slice(key.lastIndexOf('@') + 1))]));
}

export interface PlacedState {
  /** Shares already placed (0: none). */
  have: number;
  /** All the shares of this order were placed. */
  done: boolean;
  /** Shares still to buy, after the ones placed before the plan changed. */
  more: number;
  /** Shares placed beyond what the plan buys now. */
  extra: number;
}

/** How an order of the plan stands against what was already placed. */
export function placedState(o: { ticker: string; shares: number }, placed: string[]): PlacedState {
  const have = placedShares(placed).get(o.ticker) ?? 0;
  const diff = Math.round((o.shares - have) * 1e6) / 1e6;
  const done = have > 0 && diff <= SAME;
  return { have, done, more: done ? 0 : diff, extra: done && diff < -SAME ? -diff : 0 };
}

/** Tick an order, for all its shares; or untick it, back to what was placed before the plan changed. */
export function togglePlaced(placed: string[], o: { ticker: string; shares: number }): string[] {
  const key = orderKey(o);
  if (!placedState(o, placed).done) return [...placed.filter((k) => k !== key), key];
  const last = placed.filter((k) => tickerOf(k) === o.ticker).at(-1);
  return last === key ? placed.filter((k) => k !== key) : notPlaced(placed, o.ticker);
}

/** Shares that were placed and that the plan doesn't buy (any more): money that is spent, and not part of its orders. */
export function placedBeyond(
  orders: { ticker: string; shares: number; priceUsd: number }[],
  placed: string[],
  prices: Record<string, number>,
): { ticker: string; shares: number; costUsd: number }[] {
  return [...placedShares(placed)].flatMap(([ticker, have]) => {
    const order = orders.find((o) => o.ticker === ticker);
    const shares = order ? placedState(order, placed).extra : have;
    return shares > SAME ? [{ ticker, shares, costUsd: shares * (order?.priceUsd ?? prices[ticker] ?? 0) }] : [];
  });
}

/** Forget every tick of a stock: it wasn't placed after all. */
export function notPlaced(placed: string[], ticker: string): string[] {
  return placed.filter((k) => tickerOf(k) !== ticker);
}
