import { Fragment } from 'react';
import type { Category } from '../types';
import { unpricedHoldings, type CategoryValuation } from '../engine';
import { useApp } from '../state/AppState';
import { groupOf } from '../lib/targetGroups';
import { fmtAgo, fmtPercent, fmtPp, fmtShares, fmtUsd } from '../lib/format';
import { TickerList } from './TickerList';
import { WeightBar } from './WeightBar';

/**
 * A category's stocks: shares, price, value and weight now vs target, with a summary row per group.
 * While a stock it owns has no price nobody's weight is known, so none is shown.
 */
export function PositionsTable({
  category,
  valuation,
  onEditPrice,
}: {
  category: Category;
  valuation: CategoryValuation;
  onEditPrice: (ticker: string) => void;
}) {
  const { data } = useApp();
  const unpriced = unpricedHoldings([valuation]).map((h) => h.ticker);
  const known = unpriced.length === 0;
  return (
    <>
      {!known && (
        <p className="muted small-text">
          Enter a price for <TickerList tickers={unpriced} />{' '}
          {category.targets.some((t) => t.percent > 0) ? 'to compare with your targets.' : "to see each stock's part."}
        </p>
      )}
      <div className="table-wrap">
        <table className="positions">
          <thead>
            <tr>
              <th>Stock</th>
              <th className="num">Shares</th>
              <th className="num hide-sm">Price</th>
              <th className="num hide-sm">Value</th>
              <th className="bar-col hide-sm">Now vs target</th>
              <th className="num">Now</th>
              <th className="num">Target</th>
              <th className="num">Difference</th>
            </tr>
          </thead>
          <tbody>
            {valuation.positions.map((p, idx) => {
              const quote = data.prices[p.ticker];
              const isTarget = p.targetPercent > 0;
              const group = isTarget ? groupOf(category, p.ticker) : undefined;
              const firstOfGroup =
                group !== undefined &&
                !valuation.positions.slice(0, idx).some((x) => groupOf(category, x.ticker) === group);
              // Not owned and no price either: it is 0% whatever its price.
              const now = known ? (p.weightPercent ?? 0) : null;
              const diff = now === null ? null : now - p.targetPercent;
              return (
                <Fragment key={p.ticker}>
                  {firstOfGroup && <GroupRow name={group} category={category} valuation={valuation} known={known} />}
                  <tr className={group ? 'member-row' : undefined}>
                    <td>
                      <span className="ticker">{p.ticker}</span>
                      {!isTarget && (
                        <>
                          {' '}
                          <span className="badge" title="Kept, but never bought by this category">
                            not a target
                          </span>
                        </>
                      )}
                      {/* On a phone the Price column is hidden: the price is here, and is changed here. */}{' '}
                      <button
                        type="button"
                        className="link-button show-sm"
                        onClick={() => onEditPrice(p.ticker)}
                        aria-label={p.priceUsd !== null ? `Change price of ${p.ticker}, now ${fmtUsd(p.priceUsd)}` : undefined}
                      >
                        {p.priceUsd !== null ? fmtUsd(p.priceUsd) : 'enter price'}
                      </button>
                    </td>
                    <td className="num">{fmtShares(p.shares)}</td>
                    <td className="num hide-sm">
                      {p.priceUsd !== null ? (
                        <button
                          type="button"
                          className="price-button"
                          onClick={() => onEditPrice(p.ticker)}
                          title={
                            quote
                              ? `${quote.source === 'manual' ? 'Entered manually' : `From ${quote.source}`}, ${fmtAgo(quote.asOf)}. Click to change.`
                              : undefined
                          }
                        >
                          {fmtUsd(p.priceUsd)}
                          {quote?.source === 'manual' && <span className="badge">manual</span>}
                        </button>
                      ) : (
                        <button type="button" className="small warn-button" onClick={() => onEditPrice(p.ticker)}>
                          Enter price
                        </button>
                      )}
                    </td>
                    <td className="num hide-sm">{p.valueUsd !== null ? fmtUsd(p.valueUsd) : '—'}</td>
                    <td className="bar-col hide-sm">
                      <WeightBar current={now} target={p.targetPercent} color={category.color} />
                    </td>
                    <td className="num">{now !== null ? fmtPercent(now) : '—'}</td>
                    <td className="num">{isTarget ? fmtPercent(p.targetPercent) : '—'}</td>
                    <td className={`num ${diffClass(diff)}`}>{diff !== null ? fmtPp(diff) : '—'}</td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function diffClass(diff: number | null): string {
  if (diff === null) return '';
  const d = Math.abs(diff);
  return d >= 5 ? 'bad-text' : d >= 2 ? 'warn-text' : '';
}

/** Summary row for a group of stocks sharing one target: combined value and weight. */
function GroupRow({
  name,
  category,
  valuation,
  known,
}: {
  name: string;
  category: Category;
  valuation: CategoryValuation;
  known: boolean;
}) {
  const members = valuation.positions.filter((p) => p.targetPercent > 0 && groupOf(category, p.ticker) === name);
  const value = members.reduce((s, p) => s + (p.valueUsd ?? 0), 0);
  const priced = members.every((p) => p.shares === 0 || p.valueUsd !== null);
  const weight = known ? members.reduce((s, p) => s + (p.weightPercent ?? 0), 0) : null;
  const target = members.reduce((s, p) => s + p.targetPercent, 0);
  const diff = weight === null ? null : weight - target;
  return (
    <tr className="group-row">
      <td>
        <strong>{name}</strong> <span className="badge">group</span>
      </td>
      <td />
      <td className="hide-sm" />
      <td className="num hide-sm">{priced ? fmtUsd(value) : '—'}</td>
      <td className="bar-col hide-sm">
        <WeightBar current={weight} target={target} color={category.color} />
      </td>
      <td className="num">
        <strong>{weight !== null ? fmtPercent(weight) : '—'}</strong>
      </td>
      <td className="num">
        <strong>{fmtPercent(target)}</strong>
      </td>
      <td className={`num ${diffClass(diff)}`}>{diff !== null ? fmtPp(diff) : '—'}</td>
    </tr>
  );
}
