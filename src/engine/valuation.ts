import type { Category } from '../types';
import { mergedTargets, validPrice } from './targets';
import type { CategoryValuation, PositionView } from './types';

/** Value a category's holdings at the given USD prices. See docs/CALCULATION.md. */
export function valueCategory(category: Category, prices: Record<string, number>): CategoryValuation {
  const targets = mergedTargets(category);
  const sum = targets.reduce((a, t) => a + t.percent, 0);
  const scale = sum > 0 && Math.abs(sum - 100) > 1e-9 ? 100 / sum : 1;
  const targetTickers = new Set(targets.map((t) => t.ticker));

  const rows: { ticker: string; targetPercent: number }[] = [
    ...targets.map((t) => ({ ticker: t.ticker, targetPercent: t.percent * scale })),
    ...Object.entries(category.holdings)
      .filter(([t, shares]) => !targetTickers.has(t) && shares !== 0)
      .map(([t]) => t)
      .sort()
      .map((ticker) => ({ ticker, targetPercent: 0 })),
  ];

  const missingPrices: string[] = [];
  const partial = rows.map(({ ticker, targetPercent }) => {
    const shares = category.holdings[ticker] ?? 0;
    const priceUsd = validPrice(prices, ticker);
    if (priceUsd === null && (shares > 0 || targetPercent > 0)) missingPrices.push(ticker);
    return { ticker, shares, priceUsd, valueUsd: priceUsd === null ? null : shares * priceUsd, targetPercent };
  });
  const investedUsd = partial.reduce((a, p) => a + (p.valueUsd ?? 0), 0);

  const positions: PositionView[] = partial.map((p) => {
    const weightPercent = p.valueUsd === null ? null : investedUsd > 0 ? (p.valueUsd / investedUsd) * 100 : 0;
    return { ...p, weightPercent, diffPercent: weightPercent === null ? null : weightPercent - p.targetPercent };
  });

  return { categoryId: category.id, investedUsd, cashIls: category.cashIls, positions, missingPrices };
}

/**
 * Stocks the categories own that have no price, with how many shares: what a total can't count. A
 * target nobody owns yet isn't here; it is worth 0 whatever its price.
 */
export function unpricedHoldings(valuations: CategoryValuation[]): { ticker: string; shares: number }[] {
  const out = new Map<string, number>();
  for (const v of valuations) {
    for (const p of v.positions) {
      if (p.shares > 0 && p.priceUsd === null) out.set(p.ticker, (out.get(p.ticker) ?? 0) + p.shares);
    }
  }
  return [...out].map(([ticker, shares]) => ({ ticker, shares }));
}
