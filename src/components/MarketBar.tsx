import { useState, type Ref } from 'react';
import { allTickers, missingPrices, useApp } from '../state/AppState';
import { fmtAgo, fmtRate } from '../lib/format';
import { useClock } from '../lib/useClock';
import { NumberField } from './NumberField';
import { Chevron } from './PlanResultView';
import { PriceSetup } from './PriceSetup';
import { TickerList } from './TickerList';

const FX_SOURCE_LABEL = { yahoo: 'Yahoo', frankfurter: 'Frankfurter (ECB)', 'open-er-api': 'open.er-api', manual: 'entered manually' };

/** Stocks that failed for the same reason together, so each reason is said once. */
function byReason(failures: [string, string][]): [string, string[]][] {
  const out = new Map<string, string[]>();
  for (const [ticker, why] of failures) out.set(why, [...(out.get(why) ?? []), ticker]);
  return [...out];
}

/** What is known about the prices of the held and target stocks. */
function usePrices() {
  const { data, market } = useApp();
  useClock();
  const tickers = allTickers(data.categories);
  const oldest = tickers
    .map((t) => data.prices[t]?.asOf)
    .filter((x): x is string => !!x)
    .sort()[0];
  return {
    tickers,
    missing: missingPrices(data),
    /** With nowhere to get prices from, there is one thing to say, not one per stock (PriceSetup says it). */
    failures: market.priceSetup ? [] : Object.entries(market.priceFailures).filter(([t]) => tickers.includes(t)),
    updated: oldest ? `updated ${fmtAgo(oldest)}` : 'ok',
  };
}

/** The USD/ILS rate and price freshness, with a refresh button and a way to type the rate by hand (Invest page). */
export function MarketBar() {
  return (
    <section className="market-bar" aria-label="Market data">
      <MarketControls />
    </section>
  );
}

/** The same on the Portfolio page, folded to one line below what the page is for. */
export function MarketFold({ ref }: { ref?: Ref<HTMLDetailsElement> }) {
  const { data, market } = useApp();
  const { tickers, missing, failures, updated } = usePrices();
  const stale = failures.length > 0 || market.priceSetup !== null;
  return (
    <section aria-label="Market data">
      <details className="card fold market-fold" ref={ref}>
        <summary>
          <h2>Prices</h2>
          <span className="fold-summary">
            {tickers.length === 0 ? (
              'no stocks yet'
            ) : missing.length > 0 ? (
              <span className="warn-text">
                {missing.length} missing ({missing.join(', ')})
              </span>
            ) : (
              <span className={stale ? 'warn-text' : undefined}>{updated}</span>
            )}{' '}
            ·{' '}
            <span className={data.fx && !market.fxError ? undefined : 'warn-text'}>
              {data.fx ? `USD/ILS ${fmtRate(data.fx.usdIls)}` : 'no USD/ILS rate'}
            </span>
          </span>
          <Chevron />
        </summary>
        <div className="market-bar">
          <MarketControls folded />
        </div>
      </details>
    </section>
  );
}

/** `folded`: under a line that already gives the rate and the age of the prices, on a page that asks for missing ones itself. */
function MarketControls({ folded = false }: { folded?: boolean }) {
  const { data, actions, market } = useApp();
  const { tickers, missing, failures, updated } = usePrices();
  const [editingFx, setEditingFx] = useState(false);
  const [fxDraft, setFxDraft] = useState<number | null>(data.fx?.usdIls ?? null);

  return (
    <>
      <div className="market-item">
        <span className="muted">{folded ? 'USD/ILS rate' : 'USD/ILS'}</span>{' '}
        {editingFx ? (
          <form
            className="inline-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (fxDraft !== null && fxDraft > 0) {
                actions.change(`The USD/ILS rate is now ${fmtRate(fxDraft)}${data.fx ? ` (it was ${fmtRate(data.fx.usdIls)})` : ''}.`, {
                  type: 'setFx',
                  fx: { usdIls: fxDraft, asOf: new Date().toISOString(), source: 'manual' },
                });
                setEditingFx(false);
              }
            }}
          >
            <NumberField value={fxDraft} onChange={setFxDraft} aria-label="USD/ILS rate" className="narrow" autoFocus />
            <button type="submit" className="small" disabled={fxDraft === null || fxDraft <= 0}>
              Save
            </button>
            <button type="button" className="small secondary" onClick={() => setEditingFx(false)}>
              Cancel
            </button>
          </form>
        ) : (
          <>
            {!folded || !data.fx ? (
              <>
                <strong>{data.fx ? fmtRate(data.fx.usdIls) : '—'}</strong>{' '}
                {data.fx && (
                  <span className="muted small-text">
                    ({FX_SOURCE_LABEL[data.fx.source]}, {fmtAgo(data.fx.asOf)})
                  </span>
                )}
              </>
            ) : (
              `${data.fx.source === 'manual' ? '' : 'from '}${FX_SOURCE_LABEL[data.fx.source]}, ${fmtAgo(data.fx.asOf)}`
            )}{' '}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setFxDraft(data.fx?.usdIls ?? null);
                setEditingFx(true);
              }}
            >
              edit
            </button>
          </>
        )}
      </div>
      <div className="market-item">
        {!folded && (
          <>
            <span className="muted">Prices</span>{' '}
            {tickers.length === 0 ? (
              <span className="muted">no stocks yet</span>
            ) : missing.length > 0 ? (
              <span className="warn-text">
                {missing.length} missing ({missing.join(', ')})
              </span>
            ) : (
              <span>{updated}</span>
            )}
          </>
        )}
        {failures.length > 0 && (
          <details className="failures" open={folded}>
            <summary className="warn-text">{failures.length} couldn't be fetched</summary>
            <ul>
              {byReason(failures).map(([why, which]) => (
                <li key={why}>
                  <TickerList tickers={which} max={Infinity} />: {why}
                </li>
              ))}
            </ul>
          </details>
        )}
        {market.fxError && <div className="warn-text small-text">Exchange rate: {market.fxError}</div>}
        <PriceSetup when={!folded || missing.length === 0} />
      </div>
      <button
        type="button"
        className="secondary"
        onClick={() => void actions.refreshMarket()}
        disabled={market.loading}
        title={data.settings.priceProvider === 'manual' ? 'Prices are manual (see Settings); only the exchange rate is fetched' : undefined}
      >
        {market.loading ? 'Refreshing…' : data.settings.priceProvider === 'manual' ? 'Refresh rate' : 'Refresh prices'}
      </button>
    </>
  );
}
