import type { Category, TargetWeight } from '../types';
import { apportion } from '../engine/apportion';

/**
 * A category's targets as shown to the user: single stocks and groups of stocks, in order. A
 * group's `parts` are its stocks' own targets (in the order of `tickers`); `equal` when they match.
 */
export type TargetItem =
  | { kind: 'stock'; ticker: string; percent: number }
  | { kind: 'group'; name: string; percent: number; tickers: string[]; parts: number[]; equal: boolean };

export function targetItems(category: Pick<Category, 'targets'>): TargetItem[] {
  const items: TargetItem[] = [];
  for (const t of category.targets) {
    if (!t.group) {
      items.push({ kind: 'stock', ticker: t.ticker, percent: t.percent });
      continue;
    }
    const g = items.find((i): i is Extract<TargetItem, { kind: 'group' }> => i.kind === 'group' && i.name === t.group);
    if (g) {
      g.percent += t.percent;
      g.tickers.push(t.ticker);
      g.parts.push(t.percent);
      g.equal = g.parts.every((p) => Math.abs(p - g.parts[0]) < 1e-6);
    } else items.push({ kind: 'group', name: t.group, percent: t.percent, tickers: [t.ticker], parts: [t.percent], equal: true });
  }
  return items;
}

/** Group name of a target ticker, if it is in a group. */
export function groupOf(category: Pick<Category, 'targets'>, ticker: string): string | undefined {
  return category.targets.find((t) => t.ticker === ticker)?.group;
}

/**
 * The targets without a stock the category no longer buys: what is left still adds up to 100%. A stock
 * of a group leaves its part to the group's other stocks; otherwise the other targets (a group as one)
 * grow in proportion. Nothing is left when it was the only target.
 */
export function targetsWithout(category: Pick<Category, 'targets'>, ticker: string): TargetWeight[] {
  const left = { targets: category.targets.filter((t) => t.ticker !== ticker && t.percent > 0) };
  const items = targetItems(left);
  const before = targetItems(category);
  const group = groupOf(category, ticker);
  const inGroup = group !== undefined && items.some((i) => i.kind === 'group' && i.name === group);
  /** What each item is out of: a group keeps all of its target when only one of its stocks goes. */
  const weights = items.map((i) => (inGroup && i.kind === 'group' && i.name === group ? before.find((b) => b.kind === 'group' && b.name === group)!.percent : i.percent));
  const total = weights.reduce((s, w) => s + w, 0);
  // Left as they are when they already add up (as for a stock of a group); else rounded to 0.01%.
  const percents = Math.abs(total - 100) < 1e-6 ? weights : apportion(100, weights, 2);
  return items.flatMap((i, k): TargetWeight[] =>
    i.kind === 'stock'
      ? [{ ticker: i.ticker, percent: percents[k] }]
      : i.tickers.map((t, j) => ({
          ticker: t,
          percent: Math.round(((percents[k] * i.parts[j]) / i.percent) * 1e9) / 1e9,
          group: i.name,
        })),
  );
}
