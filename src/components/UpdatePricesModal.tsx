import { Fragment, useState } from 'react';
import { useApp } from '../state/AppState';
import { fmtAgo, fmtUsd, listWords } from '../lib/format';
import { Modal } from './Modal';
import { NumberField } from './NumberField';

/** A price this old is given a new date when the person leaves it as it is: they looked, and it still holds. */
const OLD_MS = 86_400_000;

/**
 * Types the prices of several stocks at once, e.g. from the broker app. `onSave` is told whether a number changed:
 * also when none did, the person said that these are the prices to work with.
 */
export function UpdatePricesModal({
  tickers,
  ordered,
  onClose,
  onSave,
}: {
  tickers: string[];
  /** How many of them, from the start, are in the orders; the others only count in the balance. */
  ordered: number;
  onClose: () => void;
  onSave: (changed: boolean) => void;
}) {
  const { data, actions } = useApp();
  /** Only what was typed: the other fields follow prices that arrive while this is open. */
  const [typed, setTyped] = useState<Record<string, number | null>>({});
  const now = (t: string) => data.prices[t]?.priceUsd ?? null;
  const priceOf = (t: string) => (t in typed ? typed[t] : now(t));
  const wrong = tickers.filter((t) => !((priceOf(t) ?? 0) > 0));
  const edited = tickers.some((t) => priceOf(t) !== now(t));

  const save = () => {
    if (wrong.length > 0) return;
    const old = (t: string) => !data.prices[t] || Date.now() - new Date(data.prices[t].asOf).getTime() > OLD_MS;
    const prices = Object.fromEntries(tickers.filter((t) => priceOf(t) !== now(t) || old(t)).map((t) => [t, priceOf(t)!]));
    const names = Object.keys(prices);
    onSave(edited);
    if (names.length > 0) {
      actions.change(`New prices for ${names.length > 4 ? `${names.length} stocks` : listWords(names)}.`, {
        type: 'setManualPrices',
        prices,
        asOf: new Date().toISOString(),
      });
    }
    onClose();
  };

  return (
    <Modal
      title="Update prices"
      onClose={onClose}
      keepOpen={edited}
      footer={
        <>
          {wrong.length > 0 && <span className="error-text footer-reason">Enter a price above 0 for {listWords(wrong)}.</span>}
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="prices-form" disabled={wrong.length > 0}>
            Use these prices
          </button>
        </>
      }
    >
      <form
        id="prices-form"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <p className="muted">Type the prices your broker shows now. The orders are worked out again with them.</p>
        <div className="amount-lines">
          {tickers.map((t, i) => (
            <Fragment key={t}>
              {i === ordered && ordered > 0 && <p className="price-others">Also counted in the balance</p>}
              <label className="amount-line-row price-row">
                <span className="amount-line-name">
                  <span className="ticker">{t}</span>
                  {data.prices[t] && (
                    <span className="muted small-text">
                      {' '}
                      {fmtUsd(data.prices[t].priceUsd)}, {fmtAgo(data.prices[t].asOf)}
                    </span>
                  )}
                </span>
                <NumberField
                  className="narrow"
                  prefix="$"
                  decimals={2}
                  value={priceOf(t)}
                  aria-label={`Price of ${t} in USD`}
                  aria-invalid={wrong.includes(t) || undefined}
                  autoFocus={i === 0}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(v) => setTyped((x) => ({ ...x, [t]: v }))}
                />
              </label>
            </Fragment>
          ))}
        </div>
      </form>
    </Modal>
  );
}
