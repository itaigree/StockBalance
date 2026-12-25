import type { Category } from '../types';
import type { CategoryValuation } from '../engine';
import { groupOf } from './targetGroups';

/** From this many points of a category's value away from its target, a stock counts as short or over. */
const OFF_TARGET = 2;

/** As shown, with one decimal: a gap that reads "2.0" counts as 2. */
const shown = (points: number) => Number(points.toFixed(1));
export const isShort = (diff: number) => shown(diff) <= -OFF_TARGET;
const isOver = (diff: number) => shown(diff) >= OFF_TARGET;

/** A stock, or a group of stocks sharing one target, and how many points it is away from the target. */
export interface Gap {
  name: string;
  group: boolean;
  points: number;
}

/**
 * Where a category stands, largest gaps first. 'over' only when nothing is short: new money goes to
 * what is short, so that is what matters. Null when there is nothing to compare: no targets, or a
 * stock it owns has no price.
 */
export type TargetStatus = { kind: 'empty' } | { kind: 'on' } | { kind: 'short' | 'over'; gaps: Gap[] } | null;

export function targetStatus(category: Category, valuation: CategoryValuation): TargetStatus {
  const targets = valuation.positions.filter((p) => p.targetPercent > 0);
  if (targets.length === 0 || valuation.positions.some((p) => p.shares > 0 && p.priceUsd === null)) return null;
  if (valuation.investedUsd <= 0) return { kind: 'empty' };

  const stocks = targets.map((p) => ({ name: p.ticker, group: groupOf(category, p.ticker), diff: (p.weightPercent ?? 0) - p.targetPercent }));
  const find = (off: (diff: number) => boolean): Gap[] => {
    const gaps: Gap[] = stocks.filter((s) => !s.group && off(s.diff)).map((s) => ({ name: s.name, group: false, points: Math.abs(s.diff) }));
    for (const name of new Set(stocks.map((s) => s.group))) {
      if (!name) continue;
      const members = stocks.filter((s) => s.group === name);
      const total = members.reduce((sum, s) => sum + s.diff, 0);
      const own = members.filter((s) => off(s.diff)).map((s) => ({ name: s.name, group: false, points: Math.abs(s.diff) }));
      // The group speaks for its stocks, unless one of them is further off than all of them together.
      if (off(total) && own.every((g) => g.points <= Math.abs(total) + 1e-9)) gaps.push({ name, group: true, points: Math.abs(total) });
      else gaps.push(...own);
    }
    return gaps.sort((a, b) => b.points - a.points);
  };
  const short = find(isShort);
  if (short.length > 0) return { kind: 'short', gaps: short };
  const over = find(isOver);
  return over.length > 0 ? { kind: 'over', gaps: over } : { kind: 'on' };
}
