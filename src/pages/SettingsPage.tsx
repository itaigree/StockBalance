import { useEffect, useRef, useState } from 'react';
import type { PriceProviderSetting } from '../types';
import { useApp } from '../state/AppState';
import { fetchPrices } from '../data/prices';
import { emptyData } from '../data/schema';
import { sampleData } from '../data/sample';
import { useBackup } from '../components/Backup';
import { BuyStrategyChoice } from '../components/BuyStrategyChoice';
import { ImportHoldings } from '../components/ImportHoldings';
import { Modal } from '../components/Modal';
import { NumberField, UNREADABLE } from '../components/NumberField';
import { RestoreBackup } from '../components/RestoreBackup';
import { COFFEE_QR, COFFEE_URL } from '../lib/coffee';
import { fmtAgo, fmtDateTime } from '../lib/format';
import { forgetInvest } from '../lib/investDraft';
import { clearRecordForm } from '../lib/recordForm';
import './SettingsPage.css';

const PROVIDERS: { id: PriceProviderSetting; label: string; help: string }[] = [
  { id: 'auto', label: 'Automatic', help: 'Tries Yahoo Finance first, then Finnhub if you set a key below.' },
  {
    id: 'yahoo',
    label: 'Yahoo Finance',
    help: 'No key needed and covers every exchange. Works when the app runs on your computer with npm start, or anywhere once you set up a price forwarder (below).',
  },
  { id: 'finnhub', label: 'Finnhub', help: 'Needs a free API key; also works on a hosted copy of the app.' },
  { id: 'manual', label: 'Manual', help: 'You type the prices yourself (the exchange rate is still fetched).' },
];

export function SettingsPage() {
  const onPhone = /Android|iPhone|iPad|iPod/.test(navigator.userAgent);
  const { data, actions } = useApp();
  const { settings } = data;
  const backup = useBackup();
  const [showKey, setShowKey] = useState(false);
  /**
   * The last forwarder test and the address it was for: shown only while that is still the address
   * (it may change by typing, a restore, deleting all data or another copy of the app).
   */
  const [lastProxyTest, setProxyTest] = useState<{
    url: string;
    run: number;
    result: { ok: boolean; text: string } | 'testing';
  } | null>(null);
  /** Counts the tests started, so only the newest one's answer is shown. */
  const proxyTestRun = useRef(0);
  const proxyTest = lastProxyTest && lastProxyTest.url === settings.yahooProxyUrl ? lastProxyTest.result : null;
  const [minOrder, setMinOrder] = useState<number | null>(settings.minOrderUsd);
  const [maxTickers, setMaxTickers] = useState<number | null>(settings.maxTickersPerPurchase);
  const [fee, setFee] = useState<number | null>(settings.fxFeePercent);
  /** Fields whose text can't be read: the saved value stays, instead of reading them as empty. */
  const [unreadable, setUnreadable] = useState({ minOrder: false, maxTickers: false, fee: false });
  /** The same, known already when the value arrives (`onValidityChange` comes just before `onChange`). */
  const unreadableNow = useRef(unreadable);
  const trackReadable = (field: keyof typeof unreadable) => (valid: boolean) => {
    if (unreadableNow.current[field] === !valid) return;
    unreadableNow.current = { ...unreadableNow.current, [field]: !valid };
    setUnreadable(unreadableNow.current);
  };
  const [confirmSample, setConfirmSample] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  // However the dialog closes, it starts empty next time.
  const closeDelete = () => {
    setConfirmDelete(false);
    setDeleteText('');
  };
  const [done, setDone] = useState<string | null>(null);

  // Follow changes made elsewhere (restoring a backup, "save as default" on the Invest page).
  useEffect(() => setMinOrder(settings.minOrderUsd), [settings.minOrderUsd]);
  useEffect(() => setMaxTickers(settings.maxTickersPerPurchase), [settings.maxTickersPerPurchase]);
  useEffect(() => setFee(settings.fxFeePercent), [settings.fxFeePercent]);

  const maxValid = maxTickers === null || (Number.isInteger(maxTickers) && maxTickers >= 1);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Settings</h1>
          <p className="muted">Where prices come from, purchase defaults, and your data.</p>
        </div>
      </div>

      {done && (
        <div className="banner info" role="status">
          {done}
        </div>
      )}

      <section className="card" aria-labelledby="prices-title">
        <h2 id="prices-title">Prices</h2>
        <fieldset className="providers">
          <legend className="visually-hidden">Price source</legend>
          {PROVIDERS.map((p) => (
            <label key={p.id} className="provider">
              <input
                type="radio"
                name="provider"
                value={p.id}
                checked={settings.priceProvider === p.id}
                onChange={() => actions.updateSettings({ priceProvider: p.id })}
              />
              <span>
                <strong>{p.label}</strong>
                <span className="muted small-text">{p.help}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <label className="field">
          Finnhub API key
          <span className="row">
            <input
              type={showKey ? 'text' : 'password'}
              value={settings.finnhubApiKey}
              onChange={(e) => actions.updateSettings({ finnhubApiKey: e.target.value.trim() })}
              autoComplete="off"
              spellCheck={false}
              className="key-input"
              aria-label="Finnhub API key"
            />
            <button type="button" className="secondary small" onClick={() => setShowKey((s) => !s)}>
              {showKey ? 'Hide' : 'Show'}
            </button>
          </span>
          <span className="hint">
            Get a free key at{' '}
            <a href="https://finnhub.io/register" target="_blank" rel="noreferrer">
              finnhub.io
            </a>
            . Only ticker symbols are sent to these services, never your holdings.
          </span>
          {settings.finnhubApiKey !== '' && (settings.priceProvider === 'manual' || settings.priceProvider === 'yahoo') && (
            <span className="warn-text small-text">This key isn't used now: choose Automatic or Finnhub above to use it.</span>
          )}
        </label>
        <label className="field forwarder-field">
          Price forwarder address (optional)
          <span className="row">
            <input
              type="text"
              inputMode="url"
              value={settings.yahooProxyUrl}
              placeholder="https://stockbalance-prices.yourname.workers.dev"
              onChange={(e) => {
                actions.updateSettings({ yahooProxyUrl: e.target.value.trim() });
              }}
              autoComplete="off"
              spellCheck={false}
              className="key-input"
              aria-label="Price forwarder address"
            />
            <button
              type="button"
              className="secondary small"
              disabled={!settings.yahooProxyUrl || proxyTest === 'testing'}
              onClick={async () => {
                const url = settings.yahooProxyUrl;
                const run = ++proxyTestRun.current;
                setProxyTest({ url, run, result: 'testing' });
                const r = await fetchPrices(['VOO'], { ...settings, priceProvider: 'yahoo' });
                // Only the newest test counts (another may have started since, also for the same address).
                setProxyTest((t) =>
                  t?.run === run
                    ? {
                        url,
                        run,
                        result: r.quotes.VOO
                          ? { ok: true, text: `Works: VOO is $${r.quotes.VOO.priceUsd.toFixed(2)}.` }
                          : { ok: false, text: r.failures.VOO ?? "It didn't work." },
                      }
                    : t,
                );
              }}
            >
              {proxyTest === 'testing' ? 'Testing…' : 'Test'}
            </button>
          </span>
          {proxyTest && proxyTest !== 'testing' && (
            <span className={proxyTest.ok ? 'good-text small-text' : 'error-text'}>{proxyTest.text}</span>
          )}
          <span className="hint">
            Your own free Cloudflare Worker that fetches Yahoo prices for the hosted app — needed for stocks outside
            the US (like MXWO.L) on your phone. Setup steps are in the{' '}
            <a href="https://github.com/itaigree/StockBalance#prices-for-every-exchange-free-price-forwarder" target="_blank" rel="noreferrer">
              README
            </a>
            .
          </span>
        </label>
      </section>

      <section className="card" aria-labelledby="defaults-title">
        <h2 id="defaults-title">Purchase defaults</h2>
        <p className="muted small-text">Used on the Invest page; you can still change them for a single purchase there.</p>
        <BuyStrategyChoice
          name="default-strategy"
          value={settings.buyStrategy}
          onChange={(buyStrategy) => actions.updateSettings({ buyStrategy })}
        />
        <div className="settings-grid">
          <label className="checkbox">
            <input
              type="checkbox"
              checked={settings.wholeShares}
              onChange={(e) => actions.updateSettings({ wholeShares: e.target.checked })}
            />
            My broker only sells whole shares
          </label>
          <label className="field">
            Minimum order
            <NumberField
              value={minOrder}
              prefix="$"
              placeholder="0"
              onValidityChange={trackReadable('minOrder')}
              onChange={(v) => {
                setMinOrder(v);
                if (unreadableNow.current.minOrder) return;
                if (v === null || v >= 0) actions.updateSettings({ minOrderUsd: v ?? 0 });
              }}
            />
            <span className="hint">Skip a stock if less than this would be bought.</span>
            {unreadable.minOrder && <span className="error-text">{UNREADABLE}</span>}
            {minOrder !== null && minOrder < 0 && <span className="error-text">0 or more.</span>}
          </label>
          <label className="field">
            Max different stocks per purchase
            <NumberField
              className="narrow"
              value={maxTickers}
              placeholder="no limit"
              onValidityChange={trackReadable('maxTickers')}
              onChange={(v) => {
                setMaxTickers(v);
                if (unreadableNow.current.maxTickers) return;
                if (v === null || (Number.isInteger(v) && v >= 1)) actions.updateSettings({ maxTickersPerPurchase: v });
              }}
            />
            <span className="hint">Leave empty for no limit.</span>
            {unreadable.maxTickers && <span className="error-text">{UNREADABLE}</span>}
            {!maxValid && <span className="error-text">A whole number, 1 or more.</span>}
          </label>
          <label className="field">
            Currency conversion fee
            <NumberField
              className="narrow"
              value={fee}
              suffix="%"
              onValidityChange={trackReadable('fee')}
              onChange={(v) => {
                setFee(v);
                if (v !== null && v >= 0 && v <= 100) actions.updateSettings({ fxFeePercent: v });
              }}
            />
            <span className="hint">What your broker charges on top of the exchange rate.</span>
            {unreadable.fee ? (
              <span className="error-text">{UNREADABLE}</span>
            ) : (
              (fee === null || fee < 0 || fee > 100) && <span className="error-text">Between 0 and 100.</span>
            )}
          </label>
        </div>
      </section>

      <section className="card" aria-labelledby="backup-title">
        <h2 id="backup-title">Backup</h2>
        <p>
          Your data is stored only in this browser. Clearing the browser's data, or using another browser or device,
          means starting empty — so make a backup now and then, especially after recording purchases, and keep it
          somewhere safe (Google Drive, iCloud, email to yourself). To move to another device, restore it there.
        </p>
        <p className="muted small-text">
          {backup.mark.at
            ? `Last backup from this browser: ${fmtAgo(backup.mark.at)} (${fmtDateTime(backup.mark.at)}).`
            : 'No backup made from this browser yet.'}
        </p>
        <div className="row">
          <button
            type="button"
            onClick={() => {
              backup.download();
              setDone('Backup downloaded.');
            }}
          >
            Download backup
          </button>
          {backup.canShare && (
            <button type="button" onClick={() => void backup.share()}>
              Save or send…
            </button>
          )}
          <RestoreBackup label="Restore from backup…" onDone={setDone} />
        </div>
        {backup.error && (
          <div className="banner error" role="alert">
            {backup.error}
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="import-title">
        <h2 id="import-title">Import holdings</h2>
        <p>
          Load your current shares from a Yahoo Finance portfolio export (Portfolio → Export). Before anything
          changes, you choose for each portfolio which category it goes into, or a new one.
        </p>
        <ImportHoldings onDone={setDone} onRestored={setDone} />
      </section>

      <section className="card danger-zone" aria-labelledby="danger-title">
        <h2 id="danger-title">Start over</h2>
        <div className="row">
          <button type="button" className="secondary" onClick={() => setConfirmSample(true)}>
            Load sample data
          </button>
          <button type="button" className="secondary danger-outline" onClick={() => setConfirmDelete(true)}>
            Delete all data
          </button>
        </div>
      </section>

      {COFFEE_URL && onPhone && (
        <p className="coffee">
          <a className="button" href={COFFEE_URL} target="_blank" rel="noopener noreferrer">
            <span aria-hidden="true">☕</span> Buy me a coffee!
          </a>
        </p>
      )}
      {COFFEE_URL && !onPhone && (
        <details
          className="coffee"
          onToggle={(e) => e.currentTarget.open && e.currentTarget.scrollIntoView?.({ block: 'nearest' })}
        >
          <summary className="button">
            <span aria-hidden="true">☕</span> Buy me a coffee!
          </summary>
          <svg viewBox="0 0 41 41" shapeRendering="crispEdges" role="img" aria-label="QR code for paying with bit">
            <path stroke="#000" d={COFFEE_QR} />
          </svg>
          <p>Scan with your phone to pay with bit</p>
        </details>
      )}

      {confirmSample && (
        <Modal
          title="Load sample data?"
          onClose={() => setConfirmSample(false)}
          footer={
            <>
              <button type="button" className="secondary" onClick={() => setConfirmSample(false)}>
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const sample = sampleData();
                  actions.startOver(sample);
                  setConfirmSample(false);
                  setDone('Sample data loaded.');
                }}
              >
                Replace with sample data
              </button>
            </>
          }
        >
          <p>This replaces everything currently in the app with example categories, so you can try it out.</p>
        </Modal>
      )}

      {confirmDelete && (
        <Modal
          title="Delete all data?"
          onClose={closeDelete}
          footer={
            <>
              <button type="button" className="secondary" onClick={closeDelete}>
                Cancel
              </button>
              <button
                type="button"
                className="danger"
                disabled={deleteText !== 'DELETE'}
                onClick={() => {
                  actions.startOver(emptyData());
                  forgetInvest();
                  clearRecordForm();
                  // The last backup no longer describes what is here.
                  backup.forget();
                  closeDelete();
                  setDone('All data deleted.');
                }}
              >
                Delete everything
              </button>
            </>
          }
        >
          <p>All categories, holdings, prices, settings and history will be deleted from this browser.</p>
          <label className="field">
            Type DELETE to confirm
            <input type="text" value={deleteText} onChange={(e) => setDeleteText(e.target.value)} autoFocus />
          </label>
        </Modal>
      )}
    </>
  );
}
