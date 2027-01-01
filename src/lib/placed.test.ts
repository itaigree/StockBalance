import { describe, expect, it } from 'vitest';
import type { Category } from '../types';
import { boughtByCategory, notPlaced, placedAt, placedBeyond, placedPrice, placedShares, placedState, readTicks, togglePlaced } from './placed';

const bnd = (shares: number, priceUsd = 70) => ({ ticker: 'BND', shares, priceUsd });
const voo = (shares: number) => ({ ticker: 'VOO', shares, priceUsd: 575 });

describe('orders ticked as placed', () => {
  it('still count after the plan changes: the rest is what is left to buy', () => {
    const placed = togglePlaced([], bnd(22));
    expect(placedState(bnd(22), placed)).toEqual({ have: 22, done: true, more: 0, extra: 0 });
    expect(placedState(bnd(24), placed)).toEqual({ have: 22, done: false, more: 2, extra: 0 });
    expect(placedState(bnd(20), placed)).toEqual({ have: 22, done: true, more: 0, extra: 2 });
    expect(placedState(voo(1), placed)).toEqual({ have: 0, done: false, more: 1, extra: 0 });
  });

  it('are for all the shares when the rest is placed too, and go back to the first part when that is unticked', () => {
    const all = togglePlaced(togglePlaced([], bnd(22)), bnd(24));
    expect(placedShares(all).get('BND')).toBe(24);
    expect(placedState(bnd(24), all).done).toBe(true);
    expect(placedShares(togglePlaced(all, bnd(24))).get('BND')).toBe(22);
  });

  it('are forgotten for a stock that was not placed after all, also when the plan buys fewer now', () => {
    const placed = togglePlaced(togglePlaced([], bnd(22)), voo(2));
    expect(notPlaced(placed, 'BND')).toMatchObject([voo(2)]);
    expect(togglePlaced(placed, bnd(20))).toMatchObject([voo(2)]);
  });

  it('leave no float noise in fractional shares', () => {
    expect(placedState(bnd(0.3), readTicks(['BND@0.1']))).toMatchObject({ more: 0.2 });
  });

  it('unticks an order at once when more of it was placed than it buys', () => {
    const ticks = togglePlaced(togglePlaced([], bnd(22)), bnd(23));
    expect(placedShares(togglePlaced(ticks, bnd(22))).size).toBe(0);
    expect(placedShares(togglePlaced(ticks, bnd(23))).get('BND')).toBe(22);
  });

  it('knows what was placed beyond the orders, and its cost', () => {
    const orders = [{ ticker: 'BND', shares: 20, priceUsd: 70 }, { ticker: 'GLD', shares: 2, priceUsd: 300 }];
    expect(placedBeyond(orders, readTicks(['BND@22', 'GLD@1', 'VOO@1']), { VOO: 575 })).toEqual([
      { ticker: 'BND', shares: 2, costUsd: 140 },
      { ticker: 'VOO', shares: 1, costUsd: 575 },
    ]);
  });

  it('remember what was paid: each part at its own price', () => {
    const ticks = togglePlaced(togglePlaced([], bnd(20, 70), undefined, '2027-01-01T10:00:00Z'), bnd(25, 80), undefined, '2027-01-02T10:00:00Z');
    expect(placedPrice(ticks, 'BND')).toBeCloseTo((20 * 70 + 5 * 80) / 25, 9);
    expect(placedAt(ticks)).toBe('2027-01-02T10:00:00Z');
    expect(placedPrice(readTicks(['BND@22']), 'BND')).toBeUndefined();
  });

  it('are read as older versions saved them, and nothing else', () => {
    expect(readTicks(['BND@22', 'X', 7, null, { ticker: 'VOO', shares: 2 }])).toEqual([{ ticker: 'BND', shares: 22 }, { ticker: 'VOO', shares: 2 }]);
    expect(readTicks(undefined)).toEqual([]);
  });

  it('belong to the categories they were for, or else to those that want the stock', () => {
    const cat = (id: string, percent: number) => ({ id, targets: [{ ticker: 'BND', percent }], holdings: {} }) as unknown as Category;
    const cats = [cat('a', 100), cat('b', 50), cat('c', 0)];
    const split = (placed: Parameters<typeof boughtByCategory>[0], list = cats) => boughtByCategory(placed, list, { a: 100, b: 200 }, { BND: 70 })[0]?.split;
    expect(split(togglePlaced([], bnd(10), { b: 9, c: 1 }))).toEqual({ b: 9, c: 1 });
    expect(split(readTicks(['BND@10']))).toEqual({ a: 5, b: 5 }); // 100 × 100% and 200 × 50%
    expect(split(togglePlaced([], bnd(10), { gone: 10 }))).toEqual({ a: 5, b: 5 });
    expect(split(readTicks(['BND@10']), [cat('c', 0)])).toBeUndefined();
  });
});
