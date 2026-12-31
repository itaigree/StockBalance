import { Fragment, useState } from 'react';
import type { Category } from '../types';
import { unpricedHoldings, type CategoryValuation } from '../engine';
import { useApp } from '../state/AppState';
import { isShort } from '../lib/onTarget';
import { groupOf } from '../lib/targetGroups';
import { fmtAgo, fmtPercent, fmtShares, fmtUsd, fmtVsTarget } from '../lib/format';
import { SharesModal } from './SharesModal';
import { TickerList } from './TickerList';
import { WeightBar } from './WeightBar';

/**
 * A category's stocks: shares, price, value and weight now vs target, with a summary row per group.
 * While a stock it owns has no price nobody's weight is known, so none is shown. A number of shares is
 * corrected, or sold from, by pressing it.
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
  const [editingShares, setEditingShares] = useState<string | null>(null);
  const unpriced = unpricedHoldings([valuation]).map((h) => h.ticker);
  const known = unpriced.length === 0;
  // Before anything is bought there is nothing to compare.
  const comparable = known && valuation.investedUsd > 0;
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
              <th className="num">vs target</th>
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
              const diff = comparable && isTarget ? (p.weightPercent ?? 0) - p.targetPercent : null;
              return (
                <Fragment key={p.ticker}>
                  {firstOfGroup && <GroupRow name={group} category={category} valuation={valuation} known={known} comparable={comparable} />}
                  <tr className={group ? 'member-row' : undefined}>
                    <td>
                      <span className="ticker">{p.ticker}</span>
                      {!isTarget && (
                        <>
                          {' '}
                          <span className="badge" title="Kept, but never bought by this category">
                            kept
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
                    <td className="num shares-cell">
                      <button
                        type="button"
                        className="price-button"
                        title="Correct the number of shares, or record a sale"
                        onClick={() => setEditingShares(p.ticker)}
                      >
                        {fmtShares(p.shares)}
                      </button>
                    </td>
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
                    <VsTarget diff={diff} />
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {editingShares && <SharesModal categoryId={category.id} ticker={editingShares} onClose={() => setEditingShares(null)} />}
    </>
  );
}

/**
 * How far a stock is from its target. Amber when it is short, which is where new money goes; plain when
 * it is over, since the app never suggests selling. Red is for what is wrong, and this isn't.
 */
function VsTarget({ diff }: { diff: number | null }) {
  return <td className={`num vs-target${diff !== null && isShort(diff) ? ' warn-text' : ''}`}>{diff !== null ? fmtVsTarget(diff) : '—'}</td>;
}

/** Summary row for a group of stocks sharing one target: combined value and weight. */
function GroupRow({
  name,
  category,
  valuation,
  known,
  comparable,
}: {
  name: string;
  category: Category;
  valuation: CategoryValuation;
  known: boolean;
  comparable: boolean;
}) {
  const members = valuation.positions.filter((p) => p.targetPercent > 0 && groupOf(category, p.ticker) === name);
  const value = members.reduce((s, p) => s + (p.valueUsd ?? 0), 0);
  const priced = members.every((p) => p.shares === 0 || p.valueUsd !== null);
  const weight = known ? members.reduce((s, p) => s + (p.weightPercent ?? 0), 0) : null;
  const target = members.reduce((s, p) => s + p.targetPercent, 0);
  const diff = weight !== null && comparable ? weight - target : null;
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
      <VsTarget diff={diff} />
    </tr>
  );
}
