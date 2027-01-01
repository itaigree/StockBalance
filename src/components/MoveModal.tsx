import { useState } from 'react';
import type { Category } from '../types';
import { moveBetweenCategories } from '../engine';
import { useApp } from '../state/AppState';
import { fmtIls, fmtOrderShares, isZeroMoney, listWords } from '../lib/format';
import { AmountLine } from './AmountLine';
import { Modal } from './Modal';
import { UNREADABLE, useUnreadable } from './NumberField';

const cashOf = (c: Category) => (c.cashIls > 0 && !isZeroMoney(c.cashIls) ? c.cashIls : 0);
const sharesOf = (c: Category) =>
  Object.entries(c.holdings)
    .filter(([, n]) => n > 0)
    .sort(([a], [b]) => a.localeCompare(b));
const hasSomething = (c: Category) => cashOf(c) > 0 || sharesOf(c).length > 0;

/** Whether there is something to move, and another category to move it to. */
export function canMove(categories: Category[], fromId?: string): boolean {
  return categories.length > 1 && categories.some((c) => (fromId === undefined || c.id === fromId) && hasSomething(c));
}

interface Props {
  /** The category to start from; otherwise the first one that has something to move. */
  fromId?: string;
  /** The stock to start with: its field gets the focus. */
  ticker?: string;
  onClose: () => void;
}

/** Moves shares and cash from one category to another. Nothing is bought or sold. */
export function MoveModal({ fromId: startFrom, ticker, onClose }: Props) {
  const { data, actions } = useApp();
  const { categories } = data;
  const [fromId, setFromId] = useState(() => startFrom ?? categories.find(hasSomething)?.id ?? '');
  const from = categories.find((c) => c.id === fromId);
  const others = categories.filter((c) => c.id !== fromId);
  const [chosenTo, setToId] = useState('');
  const to = others.find((c) => c.id === chosenTo) ?? others[0];
  const [shares, setShares] = useState<Record<string, number | null>>({});
  const [cash, setCash] = useState<number | null>(null);
  /** Fields whose text can't be read as a number (tickers, or "cash:"): not taken as empty. */
  const { unreadable, trackReadable, forgetUnreadable } = useUnreadable();

  const held = from ? sharesOf(from) : [];
  const maxCash = from ? cashOf(from) : 0;
  const problem = (id: string, n: number | null | undefined, have: number, haveText: string) =>
    unreadable.has(id) ? UNREADABLE : (n ?? 0) < 0 ? "This can't be negative." : (n ?? 0) > have + 1e-9 ? `Only ${haveText} here.` : null;
  const sharesError = (t: string, have: number) => problem(t, shares[t], have, fmtOrderShares(have));
  const cashError = problem('cash:', cash, maxCash, fmtIls(maxCash));
  const moving = held.flatMap(([t]) => (shares[t] ? [`${fmtOrderShares(shares[t])} ${t}`] : []));
  if (cash) moving.push(`${fmtIls(cash)} cash`);

  const blockedBecause =
    !from || !to
      ? 'A category was deleted or merged somewhere else.'
      : cashError || held.some(([t, have]) => sharesError(t, have))
        ? 'Check the amounts.'
        : moving.length === 0
          ? 'Enter what to move.'
          : null;

  const move = () => {
    if (blockedBecause || !from || !to) return;
    const next = moveBetweenCategories(categories, {
      fromId: from.id,
      toId: to.id,
      // Only stocks it still has (one may have gone in another window since it was typed).
      shares: Object.fromEntries(held.map(([t]) => [t, shares[t] ?? 0])),
      cashIls: cash ?? 0,
    });
    actions.change(`Moved ${listWords(moving)} from ${from.name} to ${to.name}.`, { type: 'setBooks', books: { categories: next } });
    onClose();
  };

  const edited = moving.length > 0 || unreadable.size > 0;
  return (
    <Modal
      title="Move between categories"
      onClose={onClose}
      keepOpen={edited}
      footer={
        <>
          {blockedBecause && <span className={`${edited ? 'error-text' : 'muted'} footer-reason`}>{blockedBecause}</span>}
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="move-form" disabled={blockedBecause !== null}>
            Move
          </button>
        </>
      }
    >
      <form
        id="move-form"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          move();
        }}
      >
        <p className="muted">Nothing is bought or sold: your broker account stays as it is.</p>
        <div className="row align-start">
          <label className="field grow">
            From
            <select
              value={fromId}
              onChange={(e) => {
                // What was typed is about the other category's shares.
                if (e.target.value === to?.id) setToId(fromId);
                setFromId(e.target.value);
                setShares({});
                setCash(null);
                forgetUnreadable();
              }}
            >
              {categories
                .filter((c) => hasSomething(c) || c.id === fromId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
          <label className="field grow">
            To
            <select value={to?.id ?? ''} onChange={(e) => setToId(e.target.value)}>
              {others.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {from && (
          <fieldset className="plain-fieldset amount-lines">
            <legend>What to move from {from.name}</legend>
            {held.map(([t, have]) => (
              <AmountLine
                key={`${from.id} ${t}`}
                name={<span className="ticker">{t}</span>}
                has={have === 1 ? '1 share' : `${fmtOrderShares(have)} shares`}
                value={shares[t] ?? null}
                label={`Shares of ${t} to move`}
                allLabel={`All ${fmtOrderShares(have)} shares of ${t}`}
                autoFocus={t === ticker}
                error={sharesError(t, have)}
                onChange={(v) => setShares((s) => ({ ...s, [t]: v }))}
                onAll={() => setShares((s) => ({ ...s, [t]: have }))}
                onValidityChange={trackReadable(t)}
              />
            ))}
            {maxCash > 0 || cash !== null || unreadable.has('cash:') ? (
              <AmountLine
                key={`${from.id} cash`}
                name="Cash"
                has={fmtIls(maxCash)}
                prefix="₪"
                value={cash}
                label="Cash to move in ILS"
                allLabel={`All ${fmtIls(maxCash)} of cash`}
                error={cashError}
                onChange={setCash}
                onAll={() => setCash(maxCash)}
                onValidityChange={trackReadable('cash:')}
              />
            ) : (
              <p className="muted small-text">{from.name} has no cash to move.</p>
            )}
          </fieldset>
        )}

        {!blockedBecause && (
          <div className="banner info" role="status">
            <strong>{listWords(moving)}</strong> will move from {from?.name} to {to?.name}.
          </div>
        )}
      </form>
    </Modal>
  );
}
