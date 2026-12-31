import { describe, expect, it } from 'vitest';
import type { Transaction } from '../types';
import { clearFrom, datesNear, soldNear } from './washSale';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString();
const tx = (date: string, ticker: string, kind?: 'sale', shares = 1): Transaction => ({
  id: `${date} ${ticker}`,
  ...(kind ? { kind } : {}),
  date,
  usdIls: 3.7,
  fxFeePercent: 0,
  orders: [{ ticker, shares, priceUsd: 100 }],
  allocations: [],
  cash: [],
});

describe('wash sale dates', () => {
  it('counts 30 days on each side of the sale, by calendar day', () => {
    const sale = [tx(at(2027, 1, 5), 'VTI', 'sale')];
    const near = (iso: string) => datesNear(sale, 'sale', 'VTI', iso).length > 0;
    expect(near(at(2027, 1, 5))).toBe(true);
    expect(near(at(2027, 2, 4, 23))).toBe(true);
    expect(near(at(2027, 2, 5, 1))).toBe(false);
    expect(near(at(2026, 12, 6, 1))).toBe(true);
    expect(near(at(2026, 12, 5, 23))).toBe(false);
    // The first day that is far enough.
    expect(clearFrom(sale[0].date)).toBe(at(2027, 2, 5));
    expect(near(clearFrom(sale[0].date))).toBe(false);
  });

  it('counts the days right when the clocks change in between', () => {
    // Clocks change in March and October in most places that change them.
    for (const m of [3, 10]) {
      const sale = [tx(at(2027, m, 10, 0), 'VTI', 'sale')];
      const clear = new Date(clearFrom(sale[0].date));
      expect(Math.round((Date.UTC(clear.getFullYear(), clear.getMonth(), clear.getDate()) - Date.UTC(2027, m - 1, 10)) / 86_400_000)).toBe(31);
      expect(datesNear(sale, 'sale', 'VTI', clear.toISOString())).toEqual([]);
    }
  });

  it('looks only at the same stock, and tells sales from purchases', () => {
    const all = [
      tx(at(2027, 1, 20), 'VTI', 'sale'),
      tx(at(2027, 1, 5), 'VTI', 'sale'),
      tx(at(2027, 1, 7), 'BND'),
      tx(at(2027, 1, 8), 'VTI'),
      tx(at(2026, 6, 1), 'GLD', 'sale'),
    ];
    const now = at(2027, 1, 21);
    // The last sale counts.
    expect([...soldNear(all, ['VTI', 'BND', 'GLD'], now)]).toEqual([['VTI', at(2027, 1, 20)]]);
    expect(datesNear(all, 'purchase', 'VTI', now)).toEqual([at(2027, 1, 8)]);
  });
});
