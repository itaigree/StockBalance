import { describe, expect, it } from 'vitest';
import { targetsWithout } from './targetGroups';

const sum = (ts: { percent: number }[]) => ts.reduce((s, t) => s + t.percent, 0);

describe('targetsWithout', () => {
  it('gives its part to the other targets, in proportion', () => {
    const targets = [
      { ticker: 'QQQ', percent: 50 },
      { ticker: 'VOO', percent: 30 },
      { ticker: 'GLD', percent: 20 },
    ];
    expect(targetsWithout({ targets }, 'GLD')).toEqual([
      { ticker: 'QQQ', percent: 62.5 },
      { ticker: 'VOO', percent: 37.5 },
    ]);
    const thirds = targetsWithout({ targets: [...targets, { ticker: 'IAU', percent: 0 }].map((t) => ({ ...t, percent: t.percent && 25 })).concat({ ticker: 'X', percent: 25 }) }, 'X');
    expect(sum(thirds)).toBeCloseTo(100, 9);
    expect(thirds.map((t) => t.ticker)).toEqual(['QQQ', 'VOO', 'GLD']);
  });

  it('keeps a group’s target when one of its stocks goes, and the split of the others', () => {
    const targets = [
      { ticker: 'VOO', percent: 90 },
      { ticker: 'AMZN', percent: 5, group: 'Corp' },
      { ticker: 'TSLA', percent: 3, group: 'Corp' },
      { ticker: 'MSFT', percent: 2, group: 'Corp' },
    ];
    expect(targetsWithout({ targets }, 'AMZN')).toEqual([
      { ticker: 'VOO', percent: 90 },
      { ticker: 'TSLA', percent: 6, group: 'Corp' },
      { ticker: 'MSFT', percent: 4, group: 'Corp' },
    ]);
  });

  it('drops a group with its last stock, and leaves nothing after the only target', () => {
    const corp = { ticker: 'AMZN', percent: 20, group: 'Corp' };
    expect(targetsWithout({ targets: [{ ticker: 'VOO', percent: 80 }, corp] }, 'AMZN')).toEqual([{ ticker: 'VOO', percent: 100 }]);
    expect(targetsWithout({ targets: [corp] }, 'AMZN')).toEqual([]);
  });
});
