import { Fragment, useState } from 'react';
import type { Category } from '../types';
import { unpricedHoldings, type CategoryValuation } from '../engine';
import { useApp } from '../state/AppState';
import { isShort } from '../lib/onTarget';
import { groupOf } from '../lib/targetGroups';
import { fmtPercent, fmtShares, fmtUsd, fmtVsTarget } from '../lib/format';
import { StockModal } from './StockModal';
import { TickerList } from './TickerList';
import { WeightBar } from './WeightBar';

/**
 * A category's stocks: shares, price, value and weight now vs target, with a summary row per group.
 * While a stock it owns has no price nobody's weight is known, so none is shown. Pressing a stock's line
 * opens everything that can be done with it.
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
  const [opened, setOpened] = useState<string | null>(null);
  const unpriced = unpricedHoldings([valuation]).map((h) => h.ticker);
  const known = unpriced.length === 0;
  // Before anything is bought there is nothing to compare.
  const comparable = known && valuation.investedUsd > 0;
  const enterPrice = (ticker: string) => (
    <button
      type="button"
      className="small warn-button"
      onClick={(e) => {
        e.stopPropagation();
        onEditPrice(ticker);
      }}
    >
      Enter price
    </button>
  );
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
              <th className="num hide-sm">Target</th>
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
                  <tr
                    className={`stock-row${group ? ' member-row' : ''}`}
                    onClick={() => {
                      // Not when a number was just selected with the mouse, to copy it.
                      if (!window.getSelection()?.toString()) setOpened(p.ticker);
                    }}
                  >
                    <td>
                      {/* The whole line can be pressed; this is the button a keyboard or a screen reader finds. */}
                      <button
                        type="button"
                        className="go"
                        aria-label={`${p.ticker} in ${category.name}`}
                        aria-haspopup="dialog"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpened(p.ticker);
                        }}
                      >
                        <span className="ticker">{p.ticker}</span>
                      </button>
                      {!isTarget && (
                        <>
                          {' '}
                          <span className="badge" title="Kept, but never bought by this category">
                            kept
                          </span>
                        </>
                      )}
                      {/* On a phone the Price column is hidden: the price is here. */}{' '}
                      {p.priceUsd !== null ? (
                        <span className="show-sm muted">{fmtUsd(p.priceUsd)}</span>
                      ) : (
                        <span className="show-sm">{enterPrice(p.ticker)}</span>
                      )}
                    </td>
                    <td className="num">{fmtShares(p.shares)}</td>
                    <td className="num hide-sm">
                      {p.priceUsd !== null ? (
                        <>
                          {fmtUsd(p.priceUsd)}
                          {quote?.source === 'manual' && <span className="badge">manual</span>}
                        </>
                      ) : (
                        enterPrice(p.ticker)
                      )}
                    </td>
                    <td className="num hide-sm">{p.valueUsd !== null ? fmtUsd(p.valueUsd) : '—'}</td>
                    <td className="bar-col hide-sm">
                      <WeightBar current={now} target={p.targetPercent} color={category.color} />
                    </td>
                    <td className="num">
                      {now !== null ? fmtPercent(now) : '—'}
                      {isTarget && <OfTarget percent={p.targetPercent} />}
                    </td>
                    <td className="num hide-sm">{isTarget ? fmtPercent(p.targetPercent) : '—'}</td>
                    <VsTarget diff={diff} />
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {opened && <StockModal key={opened} categoryId={category.id} ticker={opened} onClose={() => setOpened(null)} />}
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

/** On a phone the Target column is hidden: the target is under the weight now. */
function OfTarget({ percent }: { percent: number }) {
  return <span className="show-sm muted">of {fmtPercent(percent)}</span>;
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
      <td colSpan={2}>
        <strong>{name}</strong> <span className="badge">group</span>
      </td>
      <td className="hide-sm" />
      <td className="num hide-sm">{priced ? fmtUsd(value) : '—'}</td>
      <td className="bar-col hide-sm">
        <WeightBar current={weight} target={target} color={category.color} />
      </td>
      <td className="num">
        <strong>{weight !== null ? fmtPercent(weight) : '—'}</strong>
        <OfTarget percent={target} />
      </td>
      <td className="num hide-sm">
        <strong>{fmtPercent(target)}</strong>
      </td>
      <VsTarget diff={diff} />
    </tr>
  );
}
