import { placedShares, type Tick } from '../lib/placed';
import { useState } from 'react';
import type { Category } from '../types';
import { mergedTargets, type PlanResult } from '../engine';
import { fmtDate, fmtIls, fmtOrderShares, fmtUsd, listWords } from '../lib/format';
import { clearFrom } from '../lib/washSale';
import { Modal } from './Modal';
import { orderChanges } from './PlanResultView';
import './ChooseStocksModal.css';

interface Props {
  /** The stocks there is money for: the targets of the categories that get some this round. */
  stocks: string[];
  /** The categories that get money this round. */
  categories: Category[];
  /** The plan on screen: its stocks start ticked. */
  current: PlanResult;
  /** The plan with only these stocks (null when it can't be worked out now). */
  planFor: (chosen: string[]) => PlanResult | null;
  wholeShares: boolean;
  /** Orders marked as placed in the broker. */
  placed: Tick[];
  /** Stocks sold in the last 30 days, with the date. */
  sold: Map<string, string>;
  onChoose: (chosen: string[]) => void;
  onClose: () => void;
}

/** Choose which stocks to buy this round: each category's money is divided between the ones ticked. */
export function ChooseStocksModal({ stocks, categories, current, planFor, wholeShares, placed, sold, onChoose, onClose }: Props) {
  const [start] = useState(() => stocks.filter((t) => current.orders.some((o) => o.ticker === t)));
  const [ticked, setTicked] = useState(() => new Set(start));
  const chosen = stocks.filter((t) => ticked.has(t));
  const plan = chosen.length > 0 ? planFor(chosen) : null;
  const orderOf = new Map(plan?.orders.map((o) => [o.ticker, o]));
  const without = plan ? chosen.filter((t) => !orderOf.has(t)) : [];
  const placedChanges = plan ? orderChanges(current.orders, plan.orders, placed).filter((c) => c.placed) : [];
  const toggle = (t: string) =>
    setTicked((s) => {
      const next = new Set(s);
      if (!next.delete(t)) next.add(t);
      return next;
    });
  /** Not every ticked stock gets an order: the button says how many do. */
  const bought = (plan?.orders ?? []).filter((o) => ticked.has(o.ticker)).length;
  const buyLabel =
    !plan || bought === ticked.size
      ? 'Buy these'
      : bought === 0
        ? 'Use these'
        : `Buy ${bought} of the ${ticked.size} ticked`;
  const blockedBecause = chosen.length === 0 ? 'Tick at least one stock.' : !plan ? "It can't be worked out now." : null;

  return (
    <Modal
      title="Choose what to buy"
      onClose={onClose}
      keepOpen={chosen.join() !== start.join()}
      footer={
        <>
          {blockedBecause && <span className="error-text footer-reason">{blockedBecause}</span>}
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" disabled={blockedBecause !== null} onClick={() => onChoose(chosen)}>
            {buyLabel}
          </button>
        </>
      }
    >
      <div className="stack">
        <p className="muted">
          All the money of each category is divided between its stocks that you tick, to end as near to their targets as it
          can.
        </p>
        <fieldset className="plain-fieldset choose-stocks">
          <legend className="visually-hidden">Stocks to buy</legend>
          {stocks.map((t) => {
            const order = orderOf.get(t);
            return (
              <label key={t} className="choose-stock">
                <input type="checkbox" checked={ticked.has(t)} onChange={() => toggle(t)} />
                <span className="choose-name">
                  <span className="ticker">{t}</span>
                  <span className="choose-owners">
                    {categories
                      .filter((c) => mergedTargets(c).some((x) => x.ticker === t))
                      .map((c) => (
                        <span key={c.id} className="choose-owner">
                          <span className="dot" style={{ background: c.color }} />
                          {c.name}
                        </span>
                      ))}
                  </span>
                  {sold.has(t) && (
                    <span className="warn-text small-text choose-sold">
                      Sold on {fmtDate(sold.get(t)!)}: possible wash sale if bought before {fmtDate(clearFrom(sold.get(t)!))}
                    </span>
                  )}
                </span>
                <span className="choose-order num">
                  {order ? (
                    <>
                      <strong>{fmtUsd(order.costUsd)}</strong>
                      <span className="muted small-text">
                        {fmtOrderShares(order.shares)} {order.shares === 1 ? 'share' : 'shares'}
                      </span>
                    </>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </span>
              </label>
            );
          })}
        </fieldset>
        <div className="row tick-links">
          <button type="button" className="link-button" onClick={() => setTicked(new Set(stocks))}>
            Tick all
          </button>
          <button type="button" className="link-button" onClick={() => setTicked(new Set())}>
            Untick all
          </button>
        </div>
        {without.length > 0 && (
          <p className="muted small-text">
            {listWords(without)} {without.length === 1 ? 'gets' : 'get'} nothing
            {placed.length > 0
              ? ' with the money that is left'
              : `: the other stocks you ticked are further below their targets${wholeShares ? ", or what's left isn't enough for a share" : ''}`}
            .
          </p>
        )}
        {placed.length > 0 && (
          <p className="muted small-text">
            You already placed {listWords([...placedShares(placed)].map(([t, n]) => `${fmtOrderShares(n)} ${t}`))}. That stays, ticked here or
            not: only the money that is left is divided.
          </p>
        )}
        {placedChanges.length > 0 && (
          <div className="banner warn">This changes orders you already placed: {placedChanges.map((c) => c.text.replace(' (placed)', '')).join('; ')}.</div>
        )}
        {plan && (
          <div className="banner info" role="status">
            <strong>{fmtUsd(plan.totals.spentUsd)}</strong> (≈ {fmtIls(plan.totals.spentIls)}) in {plan.orders.length} order
            {plan.orders.length === 1 ? '' : 's'}. {fmtIls(plan.totals.leftoverIls)} stays as cash.
            {plan.warnings.map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
