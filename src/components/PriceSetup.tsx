import { useEffect, useId, useRef, useState } from 'react';
import { missingPrices, useApp } from '../state/AppState';
import { PriceEditModal } from './PriceEditModal';
import { TickerList } from './TickerList';

/**
 * A hosted copy (a phone) has nowhere to get prices from until the user sets it up: says so once for all
 * the stocks, with the ways to go on. `step`: on the Categories page, as the step after the first
 * category, with the key's field already open. `when`: whether this is the place to ask now; what was
 * chosen here is followed to its end either way. `beside`: under fields to type the prices in, as the other way.
 */
export function PriceSetup({ when, step = false, beside = false }: { when: boolean; step?: boolean; beside?: boolean }) {
  const { data, actions, market } = useApp();
  const missing = missingPrices(data);
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(data.settings.finnhubApiKey);
  const [chosen, setChosen] = useState<'key' | 'typing' | null>(null);
  const [typing, setTyping] = useState(false);
  const message = useRef<HTMLParagraphElement>(null);
  const errorId = useId();

  const getting = chosen === 'key' && (market.loading || market.sourceChanged);
  const asking = getting || (when && market.priceSetup !== null);
  // Not while the key is asked again: said anew when the answer is the same.
  const rejected = !getting && market.priceSetup === 'rejected';

  // The form went away with its button: go on from what became of it.
  const keyDone = chosen === 'key' && !asking;
  useEffect(() => {
    if (keyDone) message.current?.focus({ preventScroll: true });
  }, [keyDone]);

  if (!asking && chosen === null) return null;

  const useKey = () => {
    const finnhubApiKey = key.trim();
    if (!finnhubApiKey) return;
    const { priceProvider } = data.settings;
    setChosen('key');
    // The same key again (e.g. it was offline): ask once more.
    if (finnhubApiKey === data.settings.finnhubApiKey && priceProvider !== 'yahoo') void actions.refreshMarket(missing);
    else actions.updateSettings({ finnhubApiKey, priceProvider: priceProvider === 'yahoo' ? 'auto' : priceProvider });
  };
  const typeThem = () => {
    setChosen('typing');
    setTyping(missing.length > 0);
    actions.updateSettings({ priceProvider: 'manual' });
  };

  const form = (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        useKey();
      }}
    >
      <p>
        To look prices up, this copy of the app needs a key from{' '}
        <a href="https://finnhub.io/register" target="_blank" rel="noreferrer">
          finnhub.io
        </a>
        . It's free: sign up there and paste the key here.
      </p>
      <label className="field">
        Finnhub API key
        <span className="row">
          <input
            type="text"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            className="key-input"
            aria-label="Finnhub API key"
            aria-invalid={rejected || undefined}
            aria-describedby={rejected ? errorId : undefined}
            autoFocus={!step}
          />
          <button type="submit" className="secondary small" disabled={key.trim() === ''}>
            Get prices
          </button>
        </span>
        {rejected && (
          // Read out as the answer to the key sent here; one refused earlier is read with the field.
          <span className="error-text" id={errorId} role={chosen === 'key' ? 'alert' : undefined}>
            {REJECTED}
          </span>
        )}
        <span className="hint">
          Only ticker symbols are sent there, never your holdings. For stocks outside the US, set up a price forwarder in{' '}
          <a href="#/settings">Settings</a>.
        </span>
      </label>
    </form>
  );

  return (
    <div className={step ? 'card price-setup' : 'price-setup'}>
      {asking &&
        (step ? (
          <>
            <h2>Get prices for your stocks</h2>
            {form}
            <p>
              <button type="button" className="link-button" onClick={typeThem}>
                I'll type prices myself
              </button>
            </p>
          </>
        ) : beside ? (
          <>
            {rejected && !open && <p className="error-text">{REJECTED}</p>}
            <p>
              <button type="button" className="link-button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                {rejected || getting ? 'Change the key' : 'Or have them looked up, with a free key'}
              </button>
            </p>
            {open && form}
          </>
        ) : (
          <>
            {rejected && !open ? (
              <p className="error-text">{REJECTED}</p>
            ) : (
              <p>
                {missing.length > 0
                  ? "Prices aren't set up here yet."
                  : "Prices aren't set up here, so they don't update by themselves."}
              </p>
            )}
            <div className="row">
              <button type="button" className="secondary small" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
                {rejected || getting ? 'Change the key' : 'Add a free price key'}
              </button>
              <button type="button" className="secondary small" onClick={typeThem}>
                Type prices myself
              </button>
            </div>
            {open && form}
          </>
        ))}
      <p role="status" tabIndex={-1} ref={message} className={chosen === null ? 'visually-hidden' : undefined}>
        {getting ? (
          'Getting prices…'
        ) : asking || chosen === null ? null : chosen === 'typing' ? (
          'You type the prices yourself now. To change one, press its stock on the Portfolio page. Settings has the other ways to get prices.'
        ) : missing.length === 0 ? (
          'Prices are set up. They update each time you open the app.'
        ) : (
          <>
            The key is saved, but there is no price for <TickerList tickers={missing} />. You can type it on the Portfolio page.
          </>
        )}
      </p>

      {typing && missing.length > 0 && (
        <PriceEditModal
          key={missing[0]}
          ticker={missing[0]}
          onClose={() => setTyping(false)}
          // The next stock without a price follows, until none is left.
          onSaved={() => setTyping(missing.length > 1)}
        />
      )}
    </div>
  );
}

const REJECTED = "Finnhub didn't accept the price key. Check it and try again.";
