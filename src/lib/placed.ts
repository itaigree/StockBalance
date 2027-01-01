import type { Bought } from '../engine';
import type { Category } from '../types';
import { mergedTargets } from '../engine/targets';

/*
 * Orders ticked as placed in the broker. A tick is a fact about the broker account, not about the plan: it
 * keeps the stock, the number of shares, the price and the day as they were, so it still counts after the plan
 * changes. A later tick of the same stock is for all of it (22, then 24: the 22 from before and 2 more).
 */

const SAME = 1e-9;

export interface Tick {
  ticker: string;
  shares: number;
  /** The order's price, when it was ticked, and the moment (missing in ticks of older versions). */
  priceUsd?: number;
  at?: string;
  /** Which category got how many of the shares in that plan. */
  split?: Record<string, number>;
}

interface Order {
  ticker: string;
  shares: number;
  priceUsd: number;
}

/** Ticks as they were saved; older versions kept only "BND@22". */
export function readTicks(saved: unknown): Tick[] {
  if (!Array.isArray(saved)) return [];
  return saved.flatMap((t): Tick[] => {
    if (typeof t === 'string') {
      const i = t.lastIndexOf('@');
      const shares = Number(t.slice(i + 1));
      return i > 0 && shares > 0 ? [{ ticker: t.slice(0, i), shares }] : [];
    }
    return typeof t?.ticker === 'string' && t.shares > 0 ? [t as Tick] : [];
  });
}

/** How many shares of each stock were placed, by its last tick. */
export function placedShares(placed: Tick[]): Map<string, number> {
  return new Map(placed.map((t) => [t.ticker, t.shares]));
}

/** What a share of it cost on average, by its ticks; undefined when a tick doesn't know its price. */
export function placedPrice(placed: Tick[], ticker: string): number | undefined {
  let cost = 0;
  let shares = 0;
  for (const t of placed) {
    if (t.ticker !== ticker) continue;
    if (t.priceUsd === undefined) return undefined;
    // (a tick of fewer shares than the one before it is a new start)
    const from = t.shares > shares ? shares : 0;
    cost = (from > 0 ? cost : 0) + (t.shares - from) * t.priceUsd;
    shares = t.shares;
  }
  return shares > 0 ? cost / shares : undefined;
}

/** The last day something was ticked. */
export const placedAt = (placed: Tick[]): string | undefined =>
  placed
    .flatMap((t) => t.at ?? [])
    .sort()
    .at(-1);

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
export function placedState(o: { ticker: string; shares: number }, placed: Tick[]): PlacedState {
  const have = placedShares(placed).get(o.ticker) ?? 0;
  const diff = Math.round((o.shares - have) * 1e6) / 1e6;
  const done = have > 0 && diff <= SAME;
  return { have, done, more: done ? 0 : diff, extra: done && diff < -SAME ? -diff : 0 };
}

/** Tick an order, for all its shares; or untick it, back to what was placed before the plan changed. */
export function togglePlaced(placed: Tick[], o: Order, split?: Record<string, number>, at = new Date().toISOString()): Tick[] {
  const same = (t: Tick) => t.ticker === o.ticker && t.shares === o.shares;
  if (!placedState(o, placed).done) {
    return [...placed.filter((t) => !same(t)), { ticker: o.ticker, shares: o.shares, priceUsd: o.priceUsd, at, split }];
  }
  const last = placed.filter((t) => t.ticker === o.ticker).at(-1)!;
  return same(last) ? placed.filter((t) => t !== last) : notPlaced(placed, o.ticker);
}

/** Forget every tick of a stock: it wasn't placed after all. */
export const notPlaced = (placed: Tick[], ticker: string): Tick[] => placed.filter((t) => t.ticker !== ticker);

/** Whether the same shares of the same stocks were placed. */
export function samePlaced(a: Tick[], b: Tick[]): boolean {
  const [x, y] = [placedShares(a), placedShares(b)];
  return x.size === y.size && [...x].every(([t, n]) => y.get(t) === n);
}

/**
 * What was placed, for the planner to work around: for the categories it was for or, when that isn't known (any
 * more), for the ones that have the stock and money this round, by how much of it they would want. A stock that
 * no category has isn't here: nobody knows whose it is until it is recorded.
 */
export function boughtByCategory(
  placed: Tick[],
  categories: Category[],
  budgetsIls: Record<string, number>,
  prices: Record<string, number>,
): Bought[] {
  return [...placedShares(placed)].flatMap(([ticker, shares]) => {
    const priceUsd = placedPrice(placed, ticker) ?? prices[ticker];
    if (!(priceUsd > 0)) return [];
    const known = placed.filter((t) => t.ticker === ticker).at(-1)!.split;
    const weights =
      known && Object.keys(known).every((id) => categories.some((c) => c.id === id))
        ? known
        : guess(ticker, categories, budgetsIls);
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    if (!(total > 0)) return [];
    return [
      {
        ticker,
        shares,
        priceUsd,
        split: Object.fromEntries(Object.entries(weights).map(([id, w]) => [id, (shares * w) / total])),
      },
    ];
  });
}

function guess(ticker: string, categories: Category[], budgetsIls: Record<string, number>): Record<string, number> {
  const want = (c: Category) => mergedTargets(c).find((t) => t.ticker === ticker)?.percent ?? 0;
  const owners = categories.filter((c) => want(c) > 0);
  const funded = owners.filter((c) => budgetsIls[c.id] > 0);
  if (funded.length > 0) return Object.fromEntries(funded.map((c) => [c.id, budgetsIls[c.id] * want(c)]));
  return owners.length === 1 ? { [owners[0].id]: 1 } : {};
}

/** Shares that were placed and that aren't in the plan's orders: money that is spent, and not counted there. */
export function placedBeyond(
  orders: Order[],
  placed: Tick[],
  prices: Record<string, number>,
): { ticker: string; shares: number; costUsd: number }[] {
  return [...placedShares(placed)].flatMap(([ticker, have]) => {
    const order = orders.find((o) => o.ticker === ticker);
    const shares = order ? placedState(order, placed).extra : have;
    return shares > SAME
      ? [{ ticker, shares, costUsd: shares * (placedPrice(placed, ticker) ?? order?.priceUsd ?? prices[ticker] ?? 0) }]
      : [];
  });
}
