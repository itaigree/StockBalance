import { describe, expect, it } from 'vitest';
import { notPlaced, placedShares, placedState, togglePlaced, placedBeyond } from './placed';

const bnd = (shares: number) => ({ ticker: 'BND', shares });

describe('orders ticked as placed', () => {
  it('still count after the plan changes: the rest is what is left to buy', () => {
    const placed = togglePlaced([], bnd(22));
    expect(placedState(bnd(22), placed)).toEqual({ have: 22, done: true, more: 0, extra: 0 });
    expect(placedState(bnd(24), placed)).toEqual({ have: 22, done: false, more: 2, extra: 0 });
    expect(placedState(bnd(20), placed)).toEqual({ have: 22, done: true, more: 0, extra: 2 });
    expect(placedState({ ticker: 'VOO', shares: 1 }, placed)).toEqual({ have: 0, done: false, more: 1, extra: 0 });
  });

  it('are for all the shares when the rest is placed too, and go back to the first part when that is unticked', () => {
    const all = togglePlaced(togglePlaced([], bnd(22)), bnd(24));
    expect(placedShares(all).get('BND')).toBe(24);
    expect(placedState(bnd(24), all).done).toBe(true);
    expect(placedShares(togglePlaced(all, bnd(24))).get('BND')).toBe(22);
  });

  it('are forgotten for a stock that was not placed after all, also when the plan buys fewer now', () => {
    const placed = togglePlaced(togglePlaced([], bnd(22)), { ticker: 'VOO', shares: 2 });
    expect(notPlaced(placed, 'BND')).toEqual(['VOO@2']);
    expect(togglePlaced(placed, bnd(20))).toEqual(['VOO@2']);
  });

  it('leave no float noise in fractional shares', () => {
    expect(placedState(bnd(0.3), ['BND@0.1'])).toMatchObject({ more: 0.2 });
  });

  it('unticks an order at once when more of it was placed than it buys', () => {
    const ticks = togglePlaced(togglePlaced([], { ticker: 'BND', shares: 22 }), { ticker: 'BND', shares: 23 });
    expect(placedShares(togglePlaced(ticks, { ticker: 'BND', shares: 22 })).size).toBe(0);
    expect(placedShares(togglePlaced(ticks, { ticker: 'BND', shares: 23 })).get('BND')).toBe(22);
  });

  it('knows what was placed beyond the orders, and its cost', () => {
    const orders = [{ ticker: 'BND', shares: 20, priceUsd: 70 }, { ticker: 'GLD', shares: 2, priceUsd: 300 }];
    expect(placedBeyond(orders, ['BND@22', 'GLD@1', 'VOO@1'], { VOO: 575 })).toEqual([
      { ticker: 'BND', shares: 2, costUsd: 140 },
      { ticker: 'VOO', shares: 1, costUsd: 575 },
    ]);
  });
});
