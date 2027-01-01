import { useState } from 'react';
import { useApp } from '../state/AppState';
import { fmtAgo, fmtUsd, listWords } from '../lib/format';
import { Modal } from './Modal';
import { NumberField } from './NumberField';

/** A price this old is given a new date when the person leaves it as it is: they looked, and it still holds. */
const OLD_MS = 86_400_000;

/** Types the prices of several stocks at once, e.g. from the broker app, before the orders are worked out. */
export function UpdatePricesModal({ tickers, onClose, onSave }: { tickers: string[]; onClose: () => void; onSave: () => void }) {
  const { data, actions } = useApp();
  const [start] = useState(() => Object.fromEntries(tickers.map((t) => [t, data.prices[t]?.priceUsd ?? null])));
  const [typed, setTyped] = useState<Record<string, number | null>>(start);
  const wrong = tickers.filter((t) => !((typed[t] ?? 0) > 0));
  const edited = tickers.some((t) => typed[t] !== start[t]);

  const save = () => {
    if (wrong.length > 0) return;
    const old = (t: string) => !data.prices[t] || Date.now() - new Date(data.prices[t].asOf).getTime() > OLD_MS;
    const prices = Object.fromEntries(tickers.filter((t) => typed[t] !== start[t] || old(t)).map((t) => [t, typed[t]!]));
    const names = Object.keys(prices);
    if (names.length > 0) {
      onSave();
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
            <label key={t} className="amount-line-row price-row">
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
                value={typed[t]}
                aria-label={`Price of ${t} in USD`}
                aria-invalid={wrong.includes(t) || undefined}
                autoFocus={i === 0}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(v) => setTyped((x) => ({ ...x, [t]: v }))}
              />
            </label>
          ))}
        </div>
      </form>
    </Modal>
  );
}
