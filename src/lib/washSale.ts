import type { Transaction } from '../types';

/**
 * The US wash sale rule: a loss on shares sold doesn't count for tax when the same stock is bought
 * from 30 days before the sale to 30 days after it (61 days with the day of the sale). The app doesn't
 * know what the shares cost, so it can't tell whether a sale was at a loss: it goes by the dates alone.
 */
const DAYS = 30;

/** The calendar day (local) of a timestamp, as a day count. */
function dayOf(iso: string): number {
  const d = new Date(iso);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
}

/** The first day (its noon) far enough from a sale or a purchase for the opposite one. */
export function clearFrom(iso: string): string {
  const d = new Date(iso);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + DAYS + 1, 12).toISOString();
}

/** Dates of the recorded sales, or purchases, of a stock within 30 days of a date, oldest first. */
export function datesNear(transactions: Transaction[], kind: 'sale' | 'purchase', ticker: string, iso: string): string[] {
  const day = dayOf(iso);
  return transactions
    .filter((tx) => (tx.kind === 'sale') === (kind === 'sale'))
    .filter((tx) => tx.orders.some((o) => o.ticker === ticker && o.shares > 0) && Math.abs(dayOf(tx.date) - day) <= DAYS)
    .map((tx) => tx.date)
    .sort();
}

/** The stocks among these that were sold within 30 days of a date, with the date of the last such sale. */
export function soldNear(transactions: Transaction[], tickers: string[], iso: string): Map<string, string> {
  return new Map(
    tickers.flatMap((t) => {
      const last = datesNear(transactions, 'sale', t, iso).at(-1);
      return last ? [[t, last] as const] : [];
    }),
  );
}
