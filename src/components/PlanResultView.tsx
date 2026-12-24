import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Category } from '../types';
import type { CategoryPlan, PlanResult } from '../engine';
import { fmtIls, fmtOrderShares, fmtPercent, fmtRate, fmtShares, fmtUsd, isZeroMoney } from '../lib/format';
import { groupOf } from '../lib/targetGroups';
import { WeightBar } from './WeightBar';
import './PlanResultView.css';

/**
 * Whether the order lines need two lines each: measured, not guessed. The orders are laid out on one
 * line; if the table comes out wider than the receipt, they go to two lines (the cost under the
 * price). When the receipt gets wider than that one-line width again, or the plan changes, they are
 * measured on one line again. Before layout (tests) it stays false.
 */
function useStackedOrders(planKey: string): [boolean, (el: HTMLElement | null) => void] {
  const [box, setBox] = useState<HTMLElement | null>(null);
  const [stacked, setStacked] = useState(false);
  const [, setWidth] = useState(0);
  /** The one-line width of the orders, measured the last time they were on one line. */
  const oneLineWidth = useRef(0);
  useLayoutEffect(() => setStacked(false), [planKey]);
  useEffect(() => {
    if (!box || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    observer.observe(box);
    return () => observer.disconnect();
  }, [box]);
  useLayoutEffect(() => {
    const table = box?.querySelector('table');
    if (!box || !table) return;
    if (!stacked) {
      if (table.offsetWidth > box.clientWidth + 0.5) {
        oneLineWidth.current = table.offsetWidth;
        setStacked(true);
      }
    } else if (box.clientWidth >= oneLineWidth.current) {
      setStacked(false);
    }
  });
  return [stacked, setBox];
}

/** An order as placed: the same stock and number of shares (a changed plan makes it a new order). */
export function orderKey(o: { ticker: string; shares: number }): string {
  return `${o.ticker}@${o.shares}`;
}

interface OrdersProps {
  plan: PlanResult;
  categories: Category[];
  /** The rate and fee the plan was made with, for the shekel cost of the orders. */
  usdIls: number;
  fxFeePercent: number;
  /** When nothing can be bought: record the new money as cash in its categories. */
  onKeepCash?: () => void;
  /** Stocks skipped this round: not bought, their money goes to the other stocks. */
  excluded: string[];
  onSkip: (ticker: string) => void;
  onUnskip: (ticker: string) => void;
  /** Orders marked as placed in the broker (`orderKey`). */
  placed: string[];
  onTogglePlaced: (key: string) => void;
}

/**
 * The second half of the receipt: the orders to place (each number can be copied into the broker),
 * their total and what it costs in shekels, and what stays as cash.
 */
export function ReceiptOrders({
  plan,
  categories,
  usdIls,
  fxFeePercent,
  onKeepCash,
  excluded,
  onSkip,
  onUnskip,
  placed,
  onTogglePlaced,
}: OrdersProps) {
  const [copied, setCopied] = useState<string | null>(null);
  /** The number just copied (`ticker:shares` or `ticker:price`), lit up where it was tapped. */
  const [flash, setFlash] = useState<string | null>(null);
  /** The stock whose "skip" is being confirmed. */
  const [asking, setAsking] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const [stacked, measure] = useStackedOrders(JSON.stringify(plan.orders));
  const byId = new Map(categories.map((c) => [c.id, c]));

  const copy = async (text: string, what: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(`Copied ${what}`);
      setFlash(id);
    } catch {
      setCopied("Couldn't copy: select the number and copy it yourself.");
      setFlash(null);
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setCopied(null);
      setFlash(null);
    }, 2500);
  };

  if (plan.errors.length > 0) {
    return (
      <div className="banner error receipt-note" role="alert">
        <strong>Can't calculate yet:</strong>
        <ul>
          {plan.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>
    );
  }

  const placedCount = plan.orders.filter((o) => placed.includes(orderKey(o))).length;
  const leftovers = plan.categories.filter((c) => !isZeroMoney(c.leftoverIls));

  return (
    <>
      {plan.warnings.length > 0 && (
        <div className="banner warn receipt-note">
          <ul>
            {plan.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {plan.orders.length === 0 && excluded.length === 0 ? (
        <div className="receipt-section">
          <p className="receipt-empty">
            Nothing to buy with these amounts this time. Keep the money as cash in its categories, and it will be added
            to what you invest next time.
          </p>
          {onKeepCash && (
            <button type="button" onClick={onKeepCash}>
              Keep the money as cash for next time
            </button>
          )}
        </div>
      ) : (
        <section className="receipt-section" aria-labelledby="orders-title" ref={measure}>
          <div className="receipt-head-row">
            <h2 id="orders-title" className="receipt-head">
              Orders to place
            </h2>
            <span className="receipt-hint">
              {placedCount > 0 ? `${placedCount} of ${plan.orders.length} placed` : 'Tap a number to copy it'}
            </span>
          </div>
          <table className={`orders${stacked ? ' orders-stacked' : ''}`}>
            <thead className="visually-hidden">
              <tr>
                <th>Placed</th>
                <th>Stock</th>
                <th>Shares</th>
                <th>Price</th>
                <th>Cost</th>
              </tr>
            </thead>
            <tbody>
              {plan.orders.flatMap((o) => {
                const key = orderKey(o);
                const isPlaced = placed.includes(key);
                const shares = fmtOrderShares(o.shares);
                const owners = plan.categories.filter((c) => c.buys.some((b) => b.ticker === o.ticker));
                const rows = [
                  <tr key={o.ticker} className={isPlaced ? 'placed' : undefined}>
                    <td className="placed-col">
                      <button
                        type="button"
                        className="placed-toggle"
                        aria-pressed={isPlaced}
                        aria-label={`Placed ${o.ticker}`}
                        onClick={() => onTogglePlaced(key)}
                      >
                        <svg viewBox="0 0 16 16" aria-hidden="true">
                          <path d="M3.5 8.5l3 3 6-7" />
                        </svg>
                      </button>
                    </td>
                    <td className="order-stock">
                      <span className="ticker order-ticker">{o.ticker}</span>
                        <button
                          type="button"
                          className="more-button"
                          aria-label={`Skip ${o.ticker}…`}
                          aria-expanded={asking === o.ticker}
                          onClick={() => setAsking(asking === o.ticker ? null : o.ticker)}
                        >
                          <svg viewBox="0 0 16 16" aria-hidden="true">
                            <circle cx="3" cy="8" r="1.4" />
                            <circle cx="8" cy="8" r="1.4" />
                            <circle cx="13" cy="8" r="1.4" />
                          </svg>
                        </button>
                      <span className="order-owners">
                        {owners.map((c) => {
                          const cat = byId.get(c.categoryId);
                          const b = c.buys.find((x) => x.ticker === o.ticker)!;
                          return (
                            <span key={c.categoryId} className="owner-chip">
                              <span className="dot" style={{ background: cat?.color }} />
                              {cat?.name} {fmtShares(b.shares)}
                            </span>
                          );
                        })}
                      </span>
                    </td>
                    <td className="num order-shares">
                      <button
                        type="button"
                        className={`copy-num${flash === `${o.ticker}:shares` ? ' flash' : ''}`}
                        aria-label={`Copy ${shares} shares of ${o.ticker}`}
                        onClick={() => copy(String(o.shares), shares, `${o.ticker}:shares`)}
                      >
                        {shares}
                      </button>
                    </td>
                    <td className="num order-price">
                      <button
                        type="button"
                        className={`copy-num${flash === `${o.ticker}:price` ? ' flash' : ''}`}
                        aria-label={`Copy price of ${o.ticker}, ${fmtUsd(o.priceUsd)}`}
                        onClick={() => copy(o.priceUsd.toFixed(2), fmtUsd(o.priceUsd), `${o.ticker}:price`)}
                      >
                        {fmtUsd(o.priceUsd)}
                      </button>
                      {/* On a narrow phone the cost goes under the price; the cost cell stays for screen readers. */}
                      {stacked && (
                        <span className="order-cost-under" aria-hidden="true">
                          {fmtUsd(o.costUsd)}
                        </span>
                      )}
                    </td>
                    <td className="num order-cost">{fmtUsd(o.costUsd)}</td>
                  </tr>,
                ];
                if (asking === o.ticker) {
                  rows.push(
                    <tr key={`${o.ticker}-ask`} className="skip-confirm">
                      <td colSpan={5}>
                        <p>
                          Skip <strong>{o.ticker}</strong> this round? Its money goes to the other stocks, so the other
                          orders will change.
                        </p>
                        <div className="row">
                          <button
                            type="button"
                            className="small"
                            onClick={() => {
                              setAsking(null);
                              onSkip(o.ticker);
                            }}
                          >
                            Skip {o.ticker}
                          </button>
                          <button type="button" className="secondary small" onClick={() => setAsking(null)}>
                            Keep it
                          </button>
                        </div>
                      </td>
                    </tr>,
                  );
                }
                return rows;
              })}
              {excluded.map((t) => (
                <tr key={t} className="excluded-row">
                  <td className="placed-col" />
                  <td className="order-stock">
                    <span className="ticker order-ticker">{t}</span>
                  </td>
                  <td colSpan={3}>
                    <span className="muted">
                      Skipped this round; its money {plan.orders.length > 0 ? 'went to the other stocks' : 'stays as cash'}.
                    </span>{' '}
                    <button type="button" className="link-button" aria-label={`Buy ${t} again`} onClick={() => onUnskip(t)}>
                      Buy again
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td />
                <td colSpan={stacked ? 2 : 3}>
                  Orders
                  <span className="orders-ils">
                    ≈ {fmtIls(plan.totals.spentIls)} (rate {fmtRate(usdIls)}
                    {fxFeePercent ? ` + ${fxFeePercent}% fee` : ''})
                  </span>
                </td>
                <td className="num" colSpan={stacked ? 2 : 1}>
                  {fmtUsd(plan.totals.spentUsd)}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
      )}

      {(plan.orders.length > 0 || excluded.length > 0) && (
        <div className="receipt-grand">
          <div className="receipt-grand-line">
            <span>Stays as cash</span>
            <span className="num">{fmtIls(plan.totals.leftoverIls)}</span>
          </div>
          {leftovers.length > 0 && (
            <div className="receipt-grand-sub">
              {leftovers
                .map((c) => `${byId.get(c.categoryId)?.name ?? '(deleted category)'} ${fmtIls(c.leftoverIls)}`)
                .join(' · ')}
            </div>
          )}
          {/* Every stock was skipped: there is no purchase to record, only cash. */}
          {plan.orders.length === 0 && onKeepCash && (
            <button type="button" onClick={onKeepCash}>
              Keep the money as cash for next time
            </button>
          )}
        </div>
      )}
      <div className="copy-note" aria-live="polite">
        {copied}
      </div>
    </>
  );
}

/** How each category's money is spent and where its stocks end up, folded away under the receipt. */
export function CategoryDetails({ plan, categories, wholeShares }: { plan: PlanResult; categories: Category[]; wholeShares: boolean }) {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const funded = plan.categories.filter((c) => c.budgetIls > 0);
  if (plan.errors.length > 0 || funded.length === 0) return null;
  return (
    <details className="card per-category">
      <summary>
        <h2>How each category is balanced</h2>
        <Chevron />
      </summary>
      {wholeShares && plan.orders.length > 0 && (
        <p className="muted note">
          All categories share one broker account, so one order can be split between them and a category may get part of
          a share.
        </p>
      )}
      {funded.map((c) => (
        <CategoryPlanCard key={c.categoryId} plan={c} category={byId.get(c.categoryId)} />
      ))}
    </details>
  );
}

export function Chevron() {
  return (
    <svg className="chevron" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 3.5l4.5 4.5L6 12.5" />
    </svg>
  );
}

function CategoryPlanCard({ plan, category }: { plan: CategoryPlan; category: Category | undefined }) {
  const color = category?.color ?? 'var(--accent)';
  const buyOf = new Map(plan.buys.map((b) => [b.ticker, b]));
  const beforeOf = new Map(plan.before.positions.map((p) => [p.ticker, p]));

  return (
    <section className="category-plan" aria-label={`${category?.name ?? 'Category'} plan`}>
      <div className="card-header">
        <h3 className="row">
          <span className="dot" style={{ background: color }} />
          {category?.name ?? '(deleted category)'}
        </h3>
        <div className="plan-money">
          <span>
            <span className="muted">Budget </span>
            {fmtIls(plan.budgetIls)}
          </span>
          <span>
            <span className="muted">Buying </span>
            {fmtIls(plan.spentIls)}
          </span>
          <span>
            <span className="muted">Left as cash </span>
            {fmtIls(plan.leftoverIls)}
          </span>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Stock</th>
              <th className="num">Gets</th>
              <th className="num hide-sm">Cost</th>
              <th className="bar-col hide-sm">Before → after</th>
              <th className="num">Now</th>
              <th className="num">After</th>
              <th className="num">Target</th>
            </tr>
          </thead>
          <tbody>
            {plan.after.positions.map((p) => {
              const b = buyOf.get(p.ticker);
              const before = beforeOf.get(p.ticker);
              return (
                <tr key={p.ticker} className={b ? 'buying' : undefined}>
                  <td>
                    <span className="ticker">{p.ticker}</span>
                    {category && groupOf(category, p.ticker) && <div className="muted small-text">{groupOf(category, p.ticker)}</div>}
                  </td>
                  <td className="num gets">{b ? fmtShares(b.shares) : <span className="muted">—</span>}</td>
                  <td className="num hide-sm">{b ? fmtUsd(b.costUsd) : ''}</td>
                  <td className="bar-col hide-sm">
                    <WeightBar current={before?.weightPercent ?? 0} after={p.weightPercent} target={p.targetPercent} color={color} />
                  </td>
                  <td className="num">{before?.weightPercent != null ? fmtPercent(before.weightPercent) : '—'}</td>
                  <td className="num">
                    <strong>{p.weightPercent !== null ? fmtPercent(p.weightPercent) : '—'}</strong>
                  </td>
                  <td className="num">{p.targetPercent > 0 ? fmtPercent(p.targetPercent) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
