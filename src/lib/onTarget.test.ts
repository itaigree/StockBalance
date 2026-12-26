import { describe, expect, it } from 'vitest';
import type { Category } from '../types';
import { valueCategory } from '../engine';
import { fmtVsTarget } from './format';
import { targetStatus } from './onTarget';

/** A category whose stocks all cost $1, so shares are parts of 100. Targets: "A 50" or "A 25 US" (group). */
function status(targets: string[], holdings: Record<string, number>, prices: Record<string, number> = { A: 1, B: 1, C: 1, D: 1, E: 1, F: 1, X: 1 }) {
  const category: Category = {
    id: 'c',
    name: 'C',
    color: '#000000',
    targets: targets.map((t) => {
      const [ticker, percent, group] = t.split(' ');
      return { ticker, percent: Number(percent), ...(group ? { group } : {}) };
    }),
    holdings,
    cashIls: 0,
    contribution: { kind: 'remainder' },
  };
  const s = targetStatus(category, valueCategory(category, prices));
  return s === null ? null : 'gaps' in s ? `${s.kind}: ${s.gaps.map((g) => `${g.name} ${g.points.toFixed(1)}`).join(', ')}` : s.kind;
}

describe('targetStatus', () => {
  it('is on target until a stock is 2 points away, as shown', () => {
    expect(status(['A 50', 'B 50'], { A: 50, B: 50 })).toBe('on');
    expect(status(['A 50', 'B 50'], { A: 51.9, B: 48.1 })).toBe('on');
    // 1.96 is shown as 2.0.
    expect(status(['A 50', 'B 50'], { A: 51.96, B: 48.04 })).toBe('short: B 2.0');
  });

  it('names what is short, largest first, and what is over only when nothing is short', () => {
    expect(status(['A 40', 'B 30', 'C 30'], { A: 60, B: 25, C: 15 })).toBe('short: C 15.0, B 5.0');
    expect(status(['A 20', 'B 20', 'C 20', 'D 20', 'E 20'], { A: 26, B: 18.5, C: 18.5, D: 18.5, E: 18.5 })).toBe('over: A 6.0');
  });

  it('counts a stock kept without a target only through what it leaves the others short of', () => {
    expect(status(['A 50', 'B 50'], { A: 50, B: 40, X: 10 })).toBe('short: B 10.0');
    expect(status(['A 50', 'B 50'], { A: 49, B: 49, X: 2 })).toBe('on');
  });

  it('lets a group speak for its stocks, unless one of them is further off than the group', () => {
    const targets = ['A 25 US', 'B 25 US', 'C 50'];
    expect(status(targets, { A: 20, B: 20, C: 60 })).toBe('short: US 10.0');
    expect(status(targets, { A: 23.5, B: 23.5, C: 53 })).toBe('short: US 3.0');
    expect(status(targets, { A: 30, B: 17, C: 53 })).toBe('short: B 8.0');
    expect(status(targets, { A: 30, B: 20, C: 50 })).toBe('short: B 5.0');
  });

  it('has nothing to compare without targets, shares or a price', () => {
    expect(status([], { X: 10 })).toBeNull();
    expect(status(['A 100'], {})).toBe('empty');
    expect(status(['A 50', 'B 50'], { A: 1 }, { B: 1 })).toBeNull();
    // Nobody owns B, so it is 0% whatever its price.
    expect(status(['A 50', 'B 50'], { A: 1 }, { A: 1 })).toBe('short: B 50.0');
  });
});

describe('fmtVsTarget', () => {
  it('says which side of the target it is on', () => {
    expect([-6.62, 4.7, 0.04, -0.04, 12].map(fmtVsTarget)).toEqual(['6.6 under', '4.7 over', '0.0', '0.0', '12.0 over']);
  });
});
