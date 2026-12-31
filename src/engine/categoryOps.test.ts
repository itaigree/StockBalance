import { describe, expect, it } from 'vitest';
import type { Category, Transaction } from '../types';
import { mergeCategories, splitCategory, moveBetweenCategories } from './categoryOps';
import { applyTransaction, revertTransaction } from './ledger';
import { categoryPurchaseSummary } from './summary';

const cat = (id: string, holdings: Record<string, number>, cashIls: number, extra: Partial<Category> = {}): Category => ({
  id,
  name: id,
  color: '#000',
  targets: [{ ticker: 'VT', percent: 100 }],
  holdings,
  cashIls,
  contribution: { kind: 'none' },
  ...extra,
});

const eitan = cat('Eitan', { VT: 18, VTI: 6 }, 180.77, { targets: [{ ticker: 'VT', percent: 50 }, { ticker: 'VTI', percent: 50 }] });
const naveh = cat('Naveh', { VT: 6, VTI: 2 }, 170.2, { contribution: { kind: 'fixed', amountIls: 800 } });
const galit = cat('Galit', { AMZN: 480 }, 0);

// One purchase that gave shares and cash to both kids.
const tx: Transaction = {
  id: 'tx',
  date: '2026-10-22T12:00:00.000Z',
  usdIls: 3.11,
  fxFeePercent: 0,
  orders: [{ ticker: 'VTI', shares: 1, priceUsd: 373.9 }],
  allocations: [
    { categoryId: 'Eitan', ticker: 'VTI', shares: 0.5357, costUsd: 0.5357 * 373.9 },
    { categoryId: 'Naveh', ticker: 'VTI', shares: 0.4643, costUsd: 0.4643 * 373.9 },
  ],
  cash: [
    { categoryId: 'Eitan', newMoneyIls: 800, spentIls: 622.9 },
    { categoryId: 'Naveh', newMoneyIls: 800, spentIls: 539.89 },
  ],
};

describe('mergeCategories', () => {
  it('adds holdings and cash, keeps the chosen settings and removes the other category', () => {
    const r = mergeCategories([eitan, naveh, galit], [tx], { keepId: 'Eitan', absorbId: 'Naveh', name: 'Kids' });
    expect(r.categories.map((c) => c.name)).toEqual(['Kids', 'Galit']);
    expect(r.categories[0]).toEqual({ ...eitan, name: 'Kids', holdings: { VT: 24, VTI: 8 }, cashIls: 350.97 });
  });

  it('moves the absorbed category’s past purchases to the merged one', () => {
    const r = mergeCategories([eitan, naveh], [tx], { keepId: 'Eitan', absorbId: 'Naveh' });
    const t = r.transactions[0];
    expect(t.allocations).toHaveLength(1);
    expect(t.allocations[0]).toMatchObject({ categoryId: 'Eitan', ticker: 'VTI', shares: 1 });
    expect(t.allocations[0].costUsd).toBeCloseTo(373.9, 9);
    expect(t.cash).toEqual([{ categoryId: 'Eitan', newMoneyIls: 1600, spentIls: 1162.79 }]);
    const s = categoryPurchaseSummary(r.categories[0], r.transactions);
    expect(s.totals.shares.VTI).toBeCloseTo(1, 9);
    expect(s.totals.newMoneyIls).toBe(1600);
  });

  it('keeps the price paid when two parts of a purchase come together', () => {
    const t: Transaction = {
      ...tx,
      orders: [
        { ticker: 'VTI', shares: 1, priceUsd: 300 },
        { ticker: 'VTI', shares: 3, priceUsd: 400 },
      ],
      allocations: [
        { categoryId: 'Eitan', ticker: 'VTI', shares: 1, costUsd: 300, priceUsd: 300 },
        { categoryId: 'Naveh', ticker: 'VTI', shares: 3, costUsd: 1200, priceUsd: 400 },
      ],
    };
    const merged = mergeCategories([eitan, naveh], [t], { keepId: 'Eitan', absorbId: 'Naveh' }).transactions[0].allocations;
    expect(merged).toEqual([{ categoryId: 'Eitan', ticker: 'VTI', shares: 4, costUsd: 1500, priceUsd: 375 }]);
    // A part recorded before prices were kept: the merged price is unknown (the orders' average is shown).
    const old = { ...t, allocations: [t.allocations[0], { ...t.allocations[1], priceUsd: undefined }] };
    const mergedOld = mergeCategories([eitan, naveh], [old], { keepId: 'Eitan', absorbId: 'Naveh' }).transactions[0].allocations;
    expect(mergedOld[0]).not.toHaveProperty('priceUsd');
  });

  it('keeps undo working after a merge', () => {
    const before = [cat('A', { VT: 1 }, 10), cat('B', { VT: 2 }, 20)];
    const t: Transaction = {
      ...tx,
      allocations: [
        { categoryId: 'A', ticker: 'VT', shares: 1, costUsd: 100 },
        { categoryId: 'B', ticker: 'VT', shares: 3, costUsd: 300 },
      ],
      cash: [
        { categoryId: 'A', newMoneyIls: 400, spentIls: 311 },
        { categoryId: 'B', newMoneyIls: 1000, spentIls: 933 },
      ],
    };
    const applied = applyTransaction(before, t);
    const merged = mergeCategories(applied, [t], { keepId: 'A', absorbId: 'B' });
    const undone = revertTransaction(merged.categories, merged.transactions[0]);
    expect(undone[0].holdings).toEqual({ VT: 3 });
    expect(undone[0].cashIls).toBeCloseTo(30, 6);
  });

  it('rejects merging a category with itself or a missing one', () => {
    expect(() => mergeCategories([eitan], [], { keepId: 'Eitan', absorbId: 'Eitan' })).toThrow();
    expect(() => mergeCategories([eitan], [], { keepId: 'Eitan', absorbId: 'nope' })).toThrow();
  });
});

describe('splitCategory', () => {
  const newCategory = { id: 'new', name: 'Naveh', color: '#111', targets: eitan.targets, contribution: { kind: 'none' as const } };

  it('moves the chosen shares and cash to a new category right after the original', () => {
    const r = splitCategory([eitan, galit], { sourceId: 'Eitan', newCategory, moveShares: { VT: 6, VTI: 2 }, moveCashIls: 80.77 });
    expect(r.map((c) => c.name)).toEqual(['Eitan', 'Naveh', 'Galit']);
    expect(r[0].holdings).toEqual({ VT: 12, VTI: 4 });
    expect(r[0].cashIls).toBe(100);
    expect(r[1]).toMatchObject({ id: 'new', holdings: { VT: 6, VTI: 2 }, cashIls: 80.77, targets: eitan.targets });
    expect(r[1].targets).not.toBe(eitan.targets);
  });

  it('can move everything of a stock and nothing of another', () => {
    const r = splitCategory([eitan], { sourceId: 'Eitan', newCategory, moveShares: { VT: 18, VTI: 0 }, moveCashIls: 0 });
    expect(r[0].holdings).toEqual({ VTI: 6 });
    expect(r[1].holdings).toEqual({ VT: 18 });
  });

  it('refuses to move more than there is, or a duplicate name', () => {
    expect(() => splitCategory([eitan], { sourceId: 'Eitan', newCategory, moveShares: { VT: 19 }, moveCashIls: 0 })).toThrow(/only 18 VT/);
    expect(() => splitCategory([eitan], { sourceId: 'Eitan', newCategory, moveShares: {}, moveCashIls: 500 })).toThrow(/cash/);
    expect(() => splitCategory([eitan], { sourceId: 'Eitan', newCategory: { ...newCategory, name: 'eitan' }, moveShares: {}, moveCashIls: 0 })).toThrow(
      /already has this name/,
    );
  });
});

describe('moveBetweenCategories', () => {
  const from = cat('A', { VT: 5, VTI: 1.5 }, 100.5);
  const to = cat('B', { VT: 2 }, -40);
  const other = cat('C', { VT: 9 }, 7);

  it('moves shares and cash, and changes nothing else', () => {
    const before = structuredClone([from, other, to]);
    const r = moveBetweenCategories([from, other, to], { fromId: 'A', toId: 'B', shares: { VT: 1.25, VTI: 1.5 }, cashIls: 60.25 });
    expect(r).toEqual([
      { ...from, holdings: { VT: 3.75 }, cashIls: 40.25 },
      other,
      { ...to, holdings: { VT: 3.25, VTI: 1.5 }, cashIls: 20.25 },
    ]);
    expect([from, other, to]).toEqual(before);
  });

  it('gives everything back when moved the other way', () => {
    const there = moveBetweenCategories([from, to], { fromId: 'A', toId: 'B', shares: { VT: 0.1 }, cashIls: 0.1 });
    expect(moveBetweenCategories(there, { fromId: 'B', toId: 'A', shares: { VT: 0.1 }, cashIls: 0 })[0].holdings).toEqual(from.holdings);
  });

  it('refuses more than there is, nothing at all, and the same or a missing category', () => {
    const move = (o: object) => () => moveBetweenCategories([from, to], { fromId: 'A', toId: 'B', shares: {}, cashIls: 0, ...o });
    expect(move({ shares: { VT: 5.1 } })).toThrow(/only 5 VT/);
    expect(move({ shares: { VT: -1 } })).toThrow(/invalid/);
    expect(move({ cashIls: 101 })).toThrow(/cash/);
    // B owes cash, so it has none to give.
    expect(move({ fromId: 'B', toId: 'A', cashIls: 1 })).toThrow(/cash/);
    expect(move({})).toThrow('Enter what to move.');
    expect(move({ toId: 'A', cashIls: 1 })).toThrow('two different');
    expect(move({ toId: 'gone', cashIls: 1 })).toThrow('two different');
  });
});
