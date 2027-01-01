import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { Category } from '../types';
import { mergedTargets, roundWeights, type CategoryPlan, type PlannedOrder, type PlanResult } from '../engine';
import { fmtDate, fmtIls, fmtOrderShares, fmtPercent, fmtRate, fmtShares, fmtUsd, isZeroMoney, listWords } from '../lib/format';
import { placedShares, placedState, type Tick } from '../lib/placed';
import { groupOf } from '../lib/targetGroups';
import { clearFrom } from '../lib/washSale';
import { BoughtBackNote } from './WashSaleNote';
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
  /** The plan as it would be with these stocks skipped (null when it can't be worked out now). */
  previewSkipped?: (skipped: string[]) => PlanResult | null;
  /** Orders ticked as placed in the broker, also before the plan changed (`lib/placed`). */
  placed: Tick[];
  onTogglePlaced: (order: PlannedOrder) => void;
  /** Forget that a stock was placed. */
  onNotPlaced: (ticker: string) => void;
  /** Stocks sold in the last 30 days, with the date (`soldNear`). */
  sold: Map<string, string>;
  /** Those of them left out, so they aren't bought back too soon. */
  held: string[];
  onBuyBack: (ticker: string) => void;
  /** Every stock left out this round: skipped, sold lately or not chosen. */
  leftOut: string[];
  /** The stocks the user chose to buy this round (null: the app chooses), and those there was money for that weren't. */
  chosen: string[] | null;
  notChosen: string[];
  /** Opens the choice of stocks (missing when there is nothing to choose from). */
  onChoose?: () => void;
  onLetAppChoose: () => void;
  /** Said above the orders: how old their prices are, and for prices that are too old, a way to get new ones. */
  pricesNote?: ReactNode;
  oldPrices?: ReactNode;
  /** No purchase was recorded yet: say where the orders are placed, and what comes after. */
  firstTime: boolean;
  /** Categories that overspent more than their new money, with what is still missing (below 0). */
  stillOverspent: { name: string; ils: number }[];
  /** Only whole shares can be bought: money can be too little for one. */
  wholeShares: boolean;
  /** Shares placed that these orders don't count (any more), and what they cost with the fee. */
  beyond: { orders: { ticker: string; shares: number; costUsd: number }[]; ils: number };
  /** The day the orders were placed, when that wasn't today. */
  placedOn: string | null;
  /** With no order: something would be bought if no stock were skipped or left out. */
  buysOtherwise: boolean;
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
  onUnskip: unskip,
  previewSkipped,
  placed,
  onTogglePlaced,
  onNotPlaced,
  sold,
  held,
  onBuyBack,
  leftOut,
  chosen,
  notChosen,
  onChoose,
  onLetAppChoose,
  pricesNote,
  oldPrices,
  firstTime,
  stillOverspent,
  wholeShares,
  beyond,
  buysOtherwise,
  placedOn,
}: OrdersProps) {
  /** What the copy confirmation says; `value` when copying failed, to select by hand. */
  const [copied, setCopied] = useState<{ text: string; value?: string } | null>(null);
  /** What the last skip or "buy again" changed, while the plan is still the one it produced. */
  const [note, setNote] = useState<{ text: string; ordersKey: string } | null>(null);
  /** What to move focus to (a selector), once the plan has re-rendered and it is there. */
  const [focusNext, setFocusNext] = useState<string | null>(null);
  /** The number just copied (`ticker:shares` or `ticker:price`), lit up where it was tapped. */
  const [flash, setFlash] = useState<string | null>(null);
  /** The stock whose "skip" is being confirmed. */
  const [asking, setAsking] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const ordersKey = JSON.stringify(plan.orders);
  const [stacked, measure] = useStackedOrders(ordersKey);
  useEffect(() => {
    if (!focusNext) return;
    // A plan kept as it was is still shown in the first render after "Put it back": wait for the new one.
    const target = document.querySelector<HTMLElement>(focusNext);
    if (!target) return;
    target.focus();
    setFocusNext(null);
  }, [focusNext, ordersKey]);
  // Opening a skip question moves focus to it, so it is read before the buttons.
  useEffect(() => {
    if (asking) document.getElementById(`skip-ask-${asking}`)?.focus();
  }, [asking]);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const nameOf = (id: string) => byId.get(id)?.name ?? '(deleted category)';
  const skipButton = (t: string) => `[aria-label="Skip ${t}…"]`;

  /** Buys a skipped stock again, and says what that changes. */
  const onUnskip = (t: string) => {
    const preview = previewSkipped?.(excluded.filter((x) => x !== t)) ?? null;
    if (preview) {
      const changes = orderChanges(plan.orders, preview.orders, placed).filter((c) => c.ticker !== t);
      const bought = preview.orders.some((o) => o.ticker === t);
      setNote({
        text: `${bought ? `${t} is back` : `${t} isn't skipped any more, but none of it is bought with these amounts`}${
          changes.length ? `: ${changes.map((c) => c.text).join('; ')}` : ''
        }.`,
        ordersKey: JSON.stringify(preview.orders),
      });
      setFocusNext(bought ? skipButton(t) : '.change-note');
    }
    unskip(t);
  };

  const copy = async (text: string, what: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied({ text: `Copied ${what}` });
      setFlash(id);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        setCopied(null);
        setFlash(null);
      }, 2500);
    } catch {
      // The number on the button can't be selected by hand, so offer it in a field that can.
      setCopied({ text: "Couldn't copy. Press and hold to copy:", value: text });
      setFlash(null);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(null), 10000);
    }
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

  const placedCount = plan.orders.filter((o) => placedState(o, placed).done).length;
  const allPlaced = plan.orders.length > 0 && placedCount === plan.orders.length;
  /** Placed before the plan changed, and not bought by it any more. */
  const gone = [...placedShares(placed)].filter(([t]) => !plan.orders.some((o) => o.ticker === t));
  /** Nothing to list: no order, and no stock that was left out or placed. */
  const simple = plan.orders.length === 0 && excluded.length === 0 && held.length === 0 && gone.length === 0;
  const leftovers = plan.categories.filter((c) => !isZeroMoney(c.leftoverIls));
  const gotNothing = (chosen ?? []).filter((t) => !plan.orders.some((o) => o.ticker === t));
  // What the user chose isn't a warning, and with no orders at all it is said once, below.
  const notes = [
    ...plan.warnings,
    ...(plan.orders.length > 0 ? (plan.cashNotes ?? []).filter((n) => !(chosen && n.why === 'leftOut')).map((n) => n.text) : []),
  ];
  /** Why there is no order, for this plan: not enough for a share is only one of the reasons. */
  const coversDebt = isZeroMoney(plan.totals.budgetIls);
  const whyNothing = coversDebt
    ? 'All of this money covers what was overspent before, so there is nothing to buy.'
    : chosen
      ? "The stocks you chose can't be bought this time: the categories they belong to don't have enough for a share."
      : wholeShares && plan.warnings.length === 0
        ? "It isn't enough for a share this time."
        : 'Nothing is bought with these amounts this time.';
  /** And what happens with the money then. */
  const whatNow =
    gone.length > 0
      ? 'Record what you already placed.'
      : coversDebt
        ? ''
        : onKeepCash
          ? 'Keep the money as cash in its categories, and it is added to what you invest next time.'
          : `The ${fmtIls(plan.totals.budgetIls)} stays as cash, so there is nothing to record.`;
  const keepCash = onKeepCash && (
    <button type="button" onClick={onKeepCash}>
      {coversDebt ? 'Record the money without buying' : 'Keep the money as cash for next time'}
    </button>
  );
  const overspentLines = stillOverspent.map((c) => (
    <div key={c.name} className="receipt-grand-sub bad-text">
      {c.name} overspent before by more than it gets now: {fmtIls(-c.ils)} is still missing.
    </div>
  ));
  /** What stays as cash once the placed shares that aren't part of these orders are paid too. */
  const staysIls = plan.totals.leftoverIls - beyond.ils;
  const beyondWords = listWords(beyond.orders.map((b) => `${fmtOrderShares(b.shares)} ${b.ticker} (about ${fmtUsd(b.costUsd)})`));
  const moreToBuy = plan.orders.some((o) => !placedState(o, placed).done);
  const choice = chosen ? (
    <p className="choose-line">
      You chose what to buy this round.{' '}
      {gotNothing.length > 0 &&
        `${listWords(gotNothing)} ${gotNothing.length === 1 ? 'gets' : 'get'} nothing with these amounts. `}
      {notChosen.length > 0 && `Not chosen: ${listWords(notChosen)}. `}
      {onChoose && (
        <>
          <button type="button" className="link-button" onClick={onChoose}>
            Change
          </button>
          {' · '}
        </>
      )}
      <button type="button" className="link-button" onClick={onLetAppChoose}>
        Let the app choose
      </button>
    </p>
  ) : (
    onChoose &&
    (simple || placedCount > 0) && (
      <p className="choose-line">
        <button type="button" className="link-button" onClick={onChoose}>
          Choose which stocks to buy
        </button>
      </p>
    )
  );

  return (
    <>
      {notes.length > 0 && (
        <div className="banner warn receipt-note">
          <ul>
            {notes.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {beyond.orders.length > 0 && staysIls < 0 && !isZeroMoney(staysIls) && (
        <div className="banner warn receipt-note" role="status">
          What you already placed includes {beyondWords}, which these orders don't count.{' '}
          {moreToBuy ? 'Buying all of these too costs' : 'Together they cost'} {fmtIls(-staysIls)} more than you have.
          {moreToBuy && ' Skip some of these, or buy fewer shares.'}
        </div>
      )}
      {beyond.orders.length === 0 && staysIls < 0 && !isZeroMoney(staysIls) && (
        <div className="banner warn receipt-note" role="status">
          {moreToBuy
            ? `At this exchange rate, all of these cost ${fmtIls(-staysIls)} more than you have.`
            : `What you already placed costs ${fmtIls(-staysIls)} more than the money of this round${plan.around ? ', so nothing more is bought' : ''}.`}
        </div>
      )}

      {simple ? (
        <div className="receipt-section">
          <p className="receipt-empty">
            {whyNothing} {whatNow}
          </p>
          {overspentLines}
          {keepCash}
          {choice}
        </div>
      ) : (
        <section className="receipt-section" aria-labelledby="orders-title" ref={measure}>
          <div className="receipt-head-row">
            <h2 id="orders-title" className="receipt-head" tabIndex={-1}>
              {plan.orders.length > 0 ? 'Orders to place' : 'Nothing to buy'}
            </h2>
            {placedCount > 0 && (
              <span className="receipt-hint">{allPlaced ? 'All placed' : `${placedCount} of ${plan.orders.length} placed`}</span>
            )}
            {/* (beside the title, so the orders and the cash that is left are on one screen) */}
            {placedCount === 0 && !chosen && onChoose && (
              <button type="button" className="link-button head-link" onClick={onChoose}>
                Choose which stocks to buy
              </button>
            )}
          </div>
          {plan.orders.length > 0 && (
            <p className="receipt-hint orders-how">
              {allPlaced
                ? `${placedOn ? `You placed ${plan.orders.length === 1 ? 'it' : 'these'} on ${placedOn}. ` : ''}Now record the purchase, so your shares and cash are right.`
                : firstTime
                  ? "Buy these in your broker's app and tick each one. Tap a number to copy it."
                  : 'Tap a number to copy it.'}{' '}
              {pricesNote}
            </p>
          )}
          {oldPrices}
          {note && note.ordersKey === ordersKey && (
            <p className="change-note" tabIndex={-1}>
              {note.text}
            </p>
          )}
          <table className={`orders${stacked ? ' orders-stacked' : ''}`}>
            {plan.orders.length > 0 && (
              <thead>
                <tr>
                  <th className="placed-col">Placed</th>
                  <th>Stock</th>
                  <th className="num">Shares</th>
                  <th className="num">{stacked ? 'Price, cost' : 'Price'}</th>
                  <th className="num order-cost">Cost</th>
                </tr>
              </thead>
            )}
            <tbody>
              {plan.orders.flatMap((o) => {
                const state = placedState(o, placed);
                const part = state.have > 0 && !state.done;
                const shares = fmtOrderShares(o.shares);
                const owners = plan.categories.filter((c) => c.buys.some((b) => b.ticker === o.ticker));
                /** A number to carry to the broker, copied by pressing it. */
                const shareCount = (n: number) => (
                  <button
                    type="button"
                    className={`copy-num${flash === `${o.ticker}:shares` ? ' flash' : ''}`}
                    aria-label={`Copy ${fmtOrderShares(n)} ${n === 1 ? 'share' : 'shares'} of ${o.ticker}`}
                    onClick={() => copy(String(n), fmtOrderShares(n), `${o.ticker}:shares`)}
                  >
                    {fmtOrderShares(n)}
                  </button>
                );
                const rows = [
                  <tr key={o.ticker} className={`order-row${state.done ? ' placed' : ''}`}>
                    <td className="placed-col">
                      <button
                        type="button"
                        className="placed-toggle"
                        aria-pressed={state.done}
                        aria-label={`Placed ${o.ticker}`}
                        onClick={() => onTogglePlaced(o)}
                      >
                        <svg viewBox="0 0 16 16" aria-hidden="true">
                          <path d="M3.5 8.5l3 3 6-7" />
                        </svg>
                      </button>
                    </td>
                    <td className="order-stock">
                      <span className="ticker order-ticker">{o.ticker}</span>
                    </td>
                    {/* Partly placed: the number to copy is what is left to buy, in the line below. */}
                    <td className="num order-shares">
                      {part || state.extra > 0 ? <span className="order-number">{shares}</span> : shareCount(o.shares)}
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
                  <tr key={`${o.ticker}-more`} className={`order-more${state.done ? ' placed' : ''}`}>
                    <td className="placed-col" />
                    <td colSpan={4}>
                      <div className="order-more-line">
                        <span className="order-owners">
                          {owners.map((c) => (
                            <span key={c.categoryId} className="order-owner">
                              <span className="dot" style={{ background: byId.get(c.categoryId)?.color }} />
                              {nameOf(c.categoryId)}
                              <span className="hide-sm"> {fmtShares(c.buys.find((x) => x.ticker === o.ticker)!.shares, 2)}</span>
                            </span>
                          ))}
                        </span>
                        {/* (what is bought can't be skipped any more) */}
                        {!state.done && (
                          <button
                            type="button"
                            className="link-button"
                            aria-label={`Skip ${o.ticker}…`}
                            aria-expanded={asking === o.ticker}
                            onClick={() => setAsking(asking === o.ticker ? null : o.ticker)}
                          >
                            Skip
                          </button>
                        )}
                      </div>
                      {(part || state.extra > 0) && (
                        <div className="placed-before">
                          {part ? (
                            <>
                              You already placed {fmtOrderShares(state.have)}. Buy {shareCount(state.more)} more.
                            </>
                          ) : (
                            `You placed ${fmtOrderShares(state.have)}, ${fmtOrderShares(state.extra)} more than this plan buys.`
                          )}{' '}
                          <button
                            type="button"
                            className="link-button"
                            aria-label={`I didn't place it: ${o.ticker}`}
                            onClick={() => onNotPlaced(o.ticker)}
                          >
                            I didn't place it
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>,
                ];
                if (asking === o.ticker) {
                  const preview = previewSkipped?.([...excluded, o.ticker]) ?? null;
                  // What else changes (the skipped stock itself obviously drops out).
                  const changes = preview
                    ? orderChanges(plan.orders, preview.orders, placed).filter((c) => c.ticker !== o.ticker)
                    : [];
                  const placedHit = changes.filter((c) => c.placed);
                  // Said only when it's the whole story: one category buys the stock this round.
                  const owner = owners.length === 1 ? byId.get(owners[0].categoryId) : undefined;
                  const group = owner ? groupOfSkipped(o.ticker, owner, leftOut) : null;
                  const staysAsCash = preview !== null && changes.length === 0;
                  rows.push(
                    <tr key={`${o.ticker}-ask`} className="skip-confirm">
                      <td colSpan={5}>
                        <p id={`skip-ask-${o.ticker}`} tabIndex={-1}>
                          Skip <strong>{o.ticker}</strong> this round?{' '}
                          {state.have > 0 && (
                            <strong className="placed-warning">
                              The {fmtOrderShares(state.have)} you already placed {state.have === 1 ? 'stays' : 'stay'}; no more
                              of it is bought.{' '}
                            </strong>
                          )}
                          {staysAsCash
                            ? 'Its money stays as cash.'
                            : group
                              ? `It's in the ${group.name} group of ${group.category}, so its share goes to ${listWords(group.others)}, even past ${group.others.length === 1 ? 'its usual target' : 'their usual targets'}.`
                              : 'Its money goes to the other stocks.'}{' '}
                          {placedHit.length > 0 ? (
                            <strong className="placed-warning">
                              This changes orders you already placed:{' '}
                              {placedHit.map((c) => c.text.replace(' (placed)', '')).join('; ')}.
                            </strong>
                          ) : plan.orders.length === 1 && staysAsCash ? (
                            'Nothing is bought then.'
                          ) : staysAsCash ? (
                            "The other orders don't change."
                          ) : changes.length > 0 ? (
                            `The other orders change: ${changes.map((c) => c.text).join('; ')}.`
                          ) : (
                            'The other orders will change.'
                          )}
                        </p>
                        <div className="row">
                          <button
                            type="button"
                            className="small"
                            onClick={() => {
                              setAsking(null);
                              if (preview) {
                                setNote({
                                  text: `Skipped ${o.ticker}${changes.length ? `: ${changes.map((c) => c.text).join('; ')}` : ''}.`,
                                  ordersKey: JSON.stringify(preview.orders),
                                });
                              }
                              setFocusNext(`[aria-label="Put it back: ${o.ticker}"]`);
                              onSkip(o.ticker);
                            }}
                          >
                            {placedHit.length > 0 || state.have > 0 ? `Skip ${o.ticker} anyway` : `Skip ${o.ticker}`}
                          </button>
                          <button
                            type="button"
                            className="secondary small"
                            onClick={() => {
                              setAsking(null);
                              setFocusNext(skipButton(o.ticker));
                            }}
                          >
                            Keep it
                          </button>
                        </div>
                      </td>
                    </tr>,
                  );
                }
                return rows;
              })}
              {gone.map(([t, n]) => (
                <LeftOutRow key={`gone ${t}`} ticker={t} placed>
                  <span className="warn-text">
                    You already placed {fmtOrderShares(n)} {t}, and this plan doesn't buy it.
                  </span>{' '}
                  <button
                    type="button"
                    className="link-button"
                    aria-label={`I didn't place it: ${t}`}
                    onClick={() => onNotPlaced(t)}
                  >
                    I didn't place it
                  </button>
                </LeftOutRow>
              ))}
              {excluded.map((t) => (
                <LeftOutRow key={t} ticker={t}>
                  <span className="muted">
                    {plan.orders.some((o) => o.ticker === t) ? 'No more of it this round.' : 'Skipped this round.'}
                  </span>{' '}
                  <button type="button" className="link-button" aria-label={`Put it back: ${t}`} onClick={() => onUnskip(t)}>
                    Put it back
                  </button>
                </LeftOutRow>
              ))}
              {held.map((t) => (
                <LeftOutRow key={t} ticker={t}>
                  <span className="muted">
                    Left out: sold on {fmtDate(sold.get(t)!)}. If that was at a loss, US tax won't count the loss when it is
                    bought before {fmtDate(clearFrom(sold.get(t)!))} (a "wash sale").
                  </span>{' '}
                  <button type="button" className="link-button" aria-label={`Buy anyway: ${t}`} onClick={() => onBuyBack(t)}>
                    Buy anyway
                  </button>
                </LeftOutRow>
              ))}
            </tbody>
            {plan.orders.length > 0 && (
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
            )}
          </table>
          {plan.orders.length === 0 && (
            <p className="receipt-empty">
              {gone.length > 0 || coversDebt || !buysOtherwise
                ? `${whyNothing} ${whatNow}`
                : `Nothing is bought with these stocks ${excluded.length > 0 ? 'skipped' : 'left out'}. ${
                    excluded.length > 0 ? 'Put one back' : 'Buy one anyway'
                  }${onKeepCash ? ', or keep the money as cash for next time' : ''}.`}
            </p>
          )}
          <BoughtBackNote
            sold={new Map(plan.orders.flatMap((o) => (sold.has(o.ticker) ? [[o.ticker, sold.get(o.ticker)!]] : [])))}
          />
          {choice}
        </section>
      )}

      {!simple && (
        <div className="receipt-grand">
          {beyond.orders.length > 0 && (
            <div className="receipt-beyond">
              <span>Placed, and not in these orders</span>
              <span className="num">≈ {fmtIls(beyond.ils)}</span>
            </div>
          )}
          <div className={`receipt-grand-line${staysIls < 0 && !isZeroMoney(staysIls) ? ' bad-text' : ''}`}>
            <span>{staysIls < 0 && !isZeroMoney(staysIls) ? 'More than you have' : 'Stays as cash'}</span>
            <span className="num">{fmtIls(Math.abs(staysIls))}</span>
          </div>
          {/* (which category pays for shares that aren't in the plan is only known once they are recorded) */}
          {leftovers.length > 0 && beyond.orders.length === 0 && (
            <ul className={`receipt-grand-sub${leftovers.length > 3 ? ' one-each' : ''}`}>
              {leftovers.map((c) => (
                <li key={c.categoryId}>
                  <span>{nameOf(c.categoryId)}</span>{' '}
                  <span className={`num${c.leftoverIls < 0 ? ' bad-text' : ''}`}>
                    {c.leftoverIls < 0 ? `${fmtIls(-c.leftoverIls)} overspent` : fmtIls(c.leftoverIls)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {overspentLines}
          {/* Every stock was skipped: there is no purchase to record, only cash. */}
          {plan.orders.length === 0 && keepCash}
        </div>
      )}
      <div className="copy-note" aria-live="polite">
        {copied?.text}
        {copied?.value !== undefined && (
          <input
            className="copy-fallback"
            readOnly
            value={copied.value}
            size={Math.max(4, copied.value.length + 1)}
            aria-label="Number to copy"
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
      </div>
    </>
  );
}

/** A stock that isn't bought this round, and why, across the receipt. */
function LeftOutRow({ ticker, placed = false, children }: { ticker: string; placed?: boolean; children: ReactNode }) {
  return (
    <tr className={`excluded-row${placed ? ' placed-gone' : ''}`}>
      <td className="placed-col" />
      <td colSpan={4}>
        <span className="ticker order-ticker">{ticker}</span> {children}
      </td>
    </tr>
  );
}

/** How each category's money is spent and where its stocks end up, folded away under the receipt. */
export function CategoryDetails({
  plan,
  categories,
  wholeShares,
  excluded = [],
}: {
  plan: PlanResult;
  categories: Category[];
  wholeShares: boolean;
  /** Stocks skipped this round: the targets of the others change for this round. */
  excluded?: string[];
}) {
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
          All categories share one broker account, so one order can be split between them and a category may get part of a share.
        </p>
      )}
      {funded.map((c) => (
        <CategoryPlanCard key={c.categoryId} plan={c} category={byId.get(c.categoryId)} excluded={excluded} />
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

function CategoryPlanCard({
  plan,
  category,
  excluded,
}: {
  plan: CategoryPlan;
  category: Category | undefined;
  excluded: string[];
}) {
  // With stocks skipped, the others aim at a different share this round (shown under the usual one).
  const skipped = new Set(excluded);
  const roundTarget = category && excluded.length > 0 ? roundWeights(mergedTargets(category), skipped).weights : null;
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
            <span className="muted">To invest </span>
            {fmtIls(plan.budgetIls)}
          </span>
          <span>
            <span className="muted">Orders </span>
            {fmtIls(plan.spentIls)}
          </span>
          <span>
            <span className="muted">Stays as cash </span>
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
                    {category && groupOf(category, p.ticker) && (
                      <div className="muted small-text">{groupOf(category, p.ticker)}</div>
                    )}
                  </td>
                  <td className="num gets">{b ? fmtShares(b.shares) : <span className="muted">—</span>}</td>
                  <td className="num hide-sm">{b ? fmtUsd(b.costUsd) : ''}</td>
                  <td className="bar-col hide-sm">
                    <WeightBar
                      current={before?.weightPercent ?? 0}
                      after={p.weightPercent}
                      target={p.targetPercent}
                      color={color}
                    />
                  </td>
                  <td className="num">{before?.weightPercent != null ? fmtPercent(before.weightPercent) : '—'}</td>
                  <td className="num">
                    <strong>{p.weightPercent !== null ? fmtPercent(p.weightPercent) : '—'}</strong>
                  </td>
                  <td className="num target-cell">
                    <span className="own-target">{p.targetPercent > 0 ? fmtPercent(p.targetPercent) : '—'}</span>
                    {roundTarget && p.targetPercent > 0 && skipped.has(p.ticker) && <span className="round-target">skipped</span>}
                    {roundTarget &&
                      !skipped.has(p.ticker) &&
                      roundTarget.has(p.ticker) &&
                      Math.abs(roundTarget.get(p.ticker)! * 100 - p.targetPercent) >= 0.05 && (
                        <span className="round-target">{fmtPercent(roundTarget.get(p.ticker)! * 100)} this round</span>
                      )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** How the orders differ after a change: dropped, changed and added orders, placed ones marked. */
export function orderChanges(
  before: { ticker: string; shares: number }[],
  after: { ticker: string; shares: number }[],
  placed: Tick[],
): { ticker: string; text: string; placed: boolean }[] {
  const out: { ticker: string; text: string; placed: boolean }[] = [];
  const already = placedShares(placed);
  for (const b of before) {
    const a = after.find((x) => x.ticker === b.ticker);
    const wasPlaced = already.has(b.ticker);
    const name = `${b.ticker}${wasPlaced ? ' (placed)' : ''}`;
    if (!a) out.push({ ticker: b.ticker, text: `${name} drops out`, placed: wasPlaced });
    else if (a.shares !== b.shares)
      out.push({
        ticker: b.ticker,
        text: `${name} ${fmtOrderShares(b.shares)} → ${fmtOrderShares(a.shares)}`,
        placed: wasPlaced,
      });
  }
  for (const a of after) {
    if (!before.some((b) => b.ticker === a.ticker))
      out.push({ ticker: a.ticker, text: `${a.ticker} ${fmtOrderShares(a.shares)} added`, placed: false });
  }
  return out;
}

/** The group a stock is in within a category, and the group's other stocks that take its share (null if none do). */
function groupOfSkipped(
  ticker: string,
  c: Category,
  excluded: string[],
): { category: string; name: string; others: string[] } | null {
  const group = c.targets.find((x) => x.ticker === ticker)?.group;
  if (!group) return null;
  const others = c.targets
    .filter((x) => x.group === group && x.ticker !== ticker && x.percent > 0 && !excluded.includes(x.ticker))
    .map((x) => x.ticker);
  return others.length > 0 ? { category: c.name, name: group, others } : null;
}
