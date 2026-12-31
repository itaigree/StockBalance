import { useState } from 'react';
import type { Transaction } from '../types';
import { mergedTargets, transactionFromSale } from '../engine';
import { useApp } from '../state/AppState';
import { newId } from '../lib/ids';
import { dateFieldIso, fmtDate, fmtIls, fmtOrderShares, fmtRate, fmtUsd, listWords, todayLocal } from '../lib/format';
import { clearFrom, datesNear } from '../lib/washSale';
import { AmountLine } from './AmountLine';
import { Modal } from './Modal';
import { NumberField, UNREADABLE, useUnreadable } from './NumberField';
import { SoldSoonNote } from './WashSaleNote';

interface Props {
  /** Sell from this category only; otherwise from any category that owns the stock. */
  categoryId?: string;
  /** The stock to start with. */
  ticker?: string;
  onClose: () => void;
}

/**
 * Records shares that were sold in the broker app: they leave the categories that sold them, and the
 * money is added to those categories' cash, for the next purchase.
 */
export function SellModal({ categoryId, ticker: initialTicker, onClose }: Props) {
  const { data, actions } = useApp();
  const sellers = data.categories.filter((c) => categoryId === undefined || c.id === categoryId);
  const held = [...new Set(sellers.flatMap((c) => Object.keys(c.holdings).filter((t) => c.holdings[t] > 0)))].sort();
  const marketPrice = (t: string) => data.prices[t]?.priceUsd ?? null;

  const [ticker, setTicker] = useState(() => initialTicker ?? (held.length === 1 ? held[0] : ''));
  /** Shares sold, by category. */
  const [shares, setShares] = useState<Record<string, number | null>>({});
  const [startPrice, setStartPrice] = useState(() => marketPrice(ticker));
  const [price, setPrice] = useState<number | null>(startPrice);
  const [startRate] = useState(data.fx?.usdIls ?? null);
  const [rate, setRate] = useState<number | null>(startRate);
  const [received, setReceived] = useState<number | null>(null);
  const [startDate] = useState(todayLocal);
  const [date, setDate] = useState(startDate);
  const [note, setNote] = useState('');
  /** Fields whose text can't be read as a number ("shares:<category id>", "received"): not taken as empty. */
  const { unreadable, trackReadable, forgetUnreadable } = useUnreadable();

  const owners = sellers.filter((c) => (c.holdings[ticker] ?? 0) > 0);
  const chooseStock = (t: string) => {
    setTicker(t);
    setShares({});
    setStartPrice(marketPrice(t));
    setPrice(marketPrice(t));
    setReceived(null);
    forgetUnreadable();
  };

  const fee = data.settings.fxFeePercent;
  const isoDate = dateFieldIso(date);
  const total = owners.reduce((s, c) => s + (shares[c.id] ?? 0), 0);
  const sharesError = (id: string, have: number): string | null => {
    const n = shares[id] ?? 0;
    if (unreadable.has(`shares:${id}`)) return UNREADABLE;
    if (n < 0) return "Shares can't be negative.";
    return n > have + 1e-9 ? `Only ${fmtOrderShares(have)} here.` : null;
  };
  const receivedError = unreadable.has('received') ? UNREADABLE : received !== null && received < 0 ? "This can't be negative." : null;
  /** Why the sale can't be recorded yet, said next to the button. */
  const blockedBecause =
    ticker === ''
      ? 'Choose the stock you sold.'
      : owners.length === 0
      ? 'These shares are no longer here.'
      : owners.some((c) => sharesError(c.id, c.holdings[ticker]))
        ? 'Check the shares sold.'
        : !(total > 0)
          ? 'Enter how many shares you sold.'
          : !(price !== null && price > 0)
            ? 'Enter the price you sold at.'
            : !(rate !== null && rate > 0)
              ? 'Enter the USD/ILS rate you got.'
              : receivedError
                ? 'Check the money received.'
                : isoDate === null
                  ? 'Enter the date.'
                  : null;

  const saleWith = (receivedIls: number | null): Transaction =>
    transactionFromSale(
      data.categories,
      {
        ticker,
        shares: Object.fromEntries(owners.map((c) => [c.id, shares[c.id] ?? 0])),
        priceUsd: price!,
        usdIls: rate!,
        fxFeePercent: fee,
        ...(receivedIls !== null ? { receivedIls } : {}),
        date: isoDate!,
        note,
      },
      // Named when it is recorded.
      'new',
    );
  const sale = blockedBecause ? null : saleWith(received);
  const cashOf = (tx: Transaction) => tx.cash.map((c) => ({ ...c, ils: 0 - c.spentIls }));
  const sumIls = (tx: Transaction) => cashOf(tx).reduce((s, c) => s + c.ils, 0);
  /** What it comes to by the price, the rate and the fee: used while nothing is typed as received. */
  const estimate = blockedBecause ? null : sumIls(saleWith(null));

  /** The first day Invest buys the stock again (null when that day has come, or no category wants the stock). */
  const buyFrom =
    isoDate && new Date(clearFrom(isoDate)) > new Date() && data.categories.some((c) => mergedTargets(c).some((t) => t.ticker === ticker))
      ? clearFrom(isoDate)
      : null;

  const record = () => {
    if (!sale) return;
    const cash = cashOf(sale).map((x) => `${fmtIls(x.ils)} added to ${owners.find((c) => c.id === x.categoryId)?.name}'s cash`);
    actions.change(`Sale recorded: ${fmtOrderShares(total)} ${ticker}${cash.length > 0 ? `, ${listWords(cash)}` : ''}.`, {
      type: 'recordTransaction',
      tx: { ...sale, id: newId() },
    });
    onClose();
  };
  const edited =
    Object.values(shares).some((n) => n !== null) ||
    unreadable.size > 0 ||
    price !== startPrice ||
    rate !== startRate ||
    received !== null ||
    date !== startDate ||
    note !== '';
  const only = categoryId !== undefined ? sellers[0] : undefined;

  return (
    <Modal
      title={only ? `Record a sale from ${only.name}` : 'Record a sale'}
      onClose={onClose}
      keepOpen={edited}
      footer={
        <>
          {blockedBecause && <span className={`${edited ? 'error-text' : 'muted'} footer-reason`}>{blockedBecause}</span>}
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="sell-form" disabled={!sale}>
            Record sale
          </button>
        </>
      }
    >
      <form
        id="sell-form"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          record();
        }}
      >
        <p className="muted">Sell in your broker app first, then write here what was sold.</p>
        <label className="field">
          Stock
          <select value={ticker} onChange={(e) => chooseStock(e.target.value)}>
            {ticker === '' && <option value="">Choose a stock…</option>}
            {(ticker === '' || held.includes(ticker) ? held : [ticker, ...held]).map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
        {isoDate && <SoldSoonNote ticker={ticker} bought={datesNear(data.transactions, 'purchase', ticker, isoDate)} />}

        {owners.length > 0 && (
        <fieldset className="plain-fieldset amount-lines">
          <legend>Shares sold</legend>
          {owners.map((c, i) => {
            const have = c.holdings[ticker];
            return (
              <AmountLine
                key={`${c.id} ${ticker}`}
                name={
                  <>
                    <span className="dot" style={{ background: c.color }} />
                    {c.name}
                  </>
                }
                has={`has ${fmtOrderShares(have)}`}
                value={shares[c.id] ?? null}
                label={`Shares of ${ticker} sold from ${c.name}`}
                allLabel={`All ${fmtOrderShares(have)} shares of ${c.name}`}
                autoFocus={i === 0 && initialTicker !== undefined}
                error={sharesError(c.id, have)}
                onChange={(v) => setShares((s) => ({ ...s, [c.id]: v }))}
                onAll={() => setShares((s) => ({ ...s, [c.id]: have }))}
                onValidityChange={trackReadable(`shares:${c.id}`)}
              />
            );
          })}
        </fieldset>
        )}
        {data.settings.wholeShares && !blockedBecause && Math.abs(total - Math.round(total)) > 1e-6 && (
          <p className="warn-text" role="status">
            That's {fmtOrderShares(total)} shares in all, and your broker trades whole shares. Check it against the broker
            app.
          </p>
        )}

        <div className="row align-start">
          <label className="field">
            Price per share
            <NumberField
              className="narrow"
              prefix="$"
              decimals={2}
              value={price}
              onChange={setPrice}
              aria-label="Price per share sold in USD"
            />
          </label>
          <label className="field">
            USD/ILS rate
            <NumberField className="narrow" value={rate} onChange={setRate} aria-label="USD/ILS rate you got" />
          </label>
        </div>
        <label className="field">
          Money received (optional)
          <NumberField
            prefix="₪"
            decimals={2}
            value={received}
            placeholder={estimate !== null ? fmtIls(estimate).replace('₪', '') : ''}
            onChange={setReceived}
            onValidityChange={trackReadable('received')}
            aria-label="Money received in ILS"
          />
          {receivedError && <span className="error-text">{receivedError}</span>}
          <span className="hint">
            If tax or a commission was taken off, type what you really got. Left empty, it is worked out from the price and
            the rate{fee > 0 ? `, less the ${fee}% conversion fee` : ''}.
          </span>
        </label>
        <div className="row align-start">
          <label className="field">
            Date
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field grow">
            Note (optional)
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>

        {sale && (
          <div className="banner info" role="status">
            {fmtOrderShares(total)} {ticker} for {fmtUsd(total * price!)} at {fmtRate(rate!)}.{' '}
            <strong>{fmtIls(sumIls(sale))}</strong> will be added to{' '}
            {sale.allocations.length === 1
              ? `${owners.find((c) => c.id === sale.allocations[0].categoryId)?.name}'s cash`
              : `cash (${cashOf(sale)
                  .map((x) => `${owners.find((c) => c.id === x.categoryId)?.name} ${fmtIls(x.ils)}`)
                  .join(', ')})`}{' '}
            for the next purchase.
            {buyFrom && (
              <div>
                Invest leaves {ticker} out until {fmtDate(buyFrom)}, unless you ask for it, so it isn't bought back too soon
                (wash sale).
              </div>
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}
